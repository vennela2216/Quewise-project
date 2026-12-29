package com.queuewise.service;

import com.queuewise.entity.ServiceSequence;
import com.queuewise.entity.Token;
import com.queuewise.repository.ServiceSequenceRepository;
import com.queuewise.repository.TokenRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * DEVELOPER 3 - Concurrency-Safe Token Sequence Service
 * Uses PESSIMISTIC_WRITE lock on service_sequences row so two simultaneous
 * bookings never receive the same token number (e.g., GEN-006).
 */
@Service
public class ServiceSequenceService {

    private static final Pattern TOKEN_SEQUENCE_PATTERN = Pattern.compile("-(?:O|W)?(\\d+)$", Pattern.CASE_INSENSITIVE);

    @Autowired
    private ServiceSequenceRepository serviceSequenceRepository;

    @Autowired
    private TokenRepository tokenRepository;

    public ServiceSequence insert(ServiceSequence serviceSequence) {
        return serviceSequenceRepository.save(serviceSequence);
    }

    public List<ServiceSequence> insertmany(List<ServiceSequence> serviceSequences) {
        return serviceSequenceRepository.saveAll(serviceSequences);
    }

    public List<ServiceSequence> fetch() {
        return serviceSequenceRepository.findAll();
    }

    public ServiceSequence fetchbyid(Long id) {
        return serviceSequenceRepository.findById(id).orElse(null);
    }

    public ServiceSequence update(Long id, ServiceSequence s) {
        ServiceSequence existing = serviceSequenceRepository.findById(id).orElse(null);
        if (existing != null) {
            if (s.getTenantId() != null) existing.setTenantId(s.getTenantId());
            if (s.getBranchId() != null) existing.setBranchId(s.getBranchId());
            if (s.getServiceId() != null) existing.setServiceId(s.getServiceId());
            if (s.getSequenceDate() != null) existing.setSequenceDate(s.getSequenceDate());
            if (s.getLastNumber() != null) existing.setLastNumber(s.getLastNumber());
            return serviceSequenceRepository.save(existing);
        }
        return null;
    }

    public String deletebyid(Long id) {
        if (serviceSequenceRepository.existsById(id)) {
            serviceSequenceRepository.deleteById(id);
            return "deleted successfully";
        }
        return "id not found";
    }

    @Transactional
    public String generateTokenNumber(
            Long tenantId,
            Long branchId,
            Long serviceId,
            String serviceCode) {
        return generateTokenNumber(tenantId, branchId, serviceId, serviceCode, LocalDate.now());
    }

    @Transactional
    public String generateTokenNumber(
            Long tenantId,
            Long branchId,
            Long serviceId,
            String serviceCode,
            LocalDate sequenceDate) {
        return generateTokenNumber(tenantId, branchId, serviceId, serviceCode, sequenceDate, "WALK_IN");
    }

    @Transactional
    public String generateTokenNumber(
            Long tenantId,
            Long branchId,
            Long serviceId,
            String serviceCode,
            LocalDate sequenceDate,
            String source) {
        serviceSequenceRepository.initializeSequence(tenantId, branchId, serviceId, sequenceDate);

        ServiceSequence sequence = serviceSequenceRepository.findSequenceForUpdate(
                tenantId, branchId, serviceId, sequenceDate
        ).orElseThrow(() -> new IllegalStateException("Service sequence not found"));

        String tokenPrefix = serviceCode + "-";
        int maxExistingNumber = tokenRepository.findAll().stream()
                .filter(token -> Objects.equals(token.getTenantId(), tenantId))
                .filter(token -> Objects.equals(token.getBranchId(), branchId))
                .filter(token -> token.getIssuedAt() != null
                        && token.getIssuedAt().toLocalDate().equals(sequenceDate))
                .map(Token::getTokenNumber)
                .filter(number -> number != null && number.regionMatches(
                        true, 0, tokenPrefix, 0, tokenPrefix.length()))
                .mapToInt(this::sequenceNumber)
                .max()
                .orElse(0);
        int nextNumber = Math.max(
                sequence.getLastNumber() == null ? 0 : sequence.getLastNumber(),
                maxExistingNumber
        ) + 1;
        sequence.setLastNumber(nextNumber);
        serviceSequenceRepository.save(sequence);

        String channel = source != null
                && ("ONLINE".equalsIgnoreCase(source) || "APPOINTMENT".equalsIgnoreCase(source))
                ? "O" : "W";
        return String.format("%s-%s%03d", serviceCode, channel, nextNumber);
    }

    private int sequenceNumber(String tokenNumber) {
        Matcher matcher = TOKEN_SEQUENCE_PATTERN.matcher(tokenNumber);
        if (!matcher.find()) return 0;
        try {
            return Integer.parseInt(matcher.group(1));
        } catch (NumberFormatException ignored) {
            return 0;
        }
    }

    @Transactional
    public void resetTodaySequences(Long tenantId, Long branchId) {
        resetTodaySequences(tenantId, branchId, null);
    }

    @Transactional
    public void resetTodaySequences(Long tenantId, Long branchId, Long serviceId) {
        LocalDate today = LocalDate.now();
        List<ServiceSequence> sequences = serviceSequenceRepository
                .findByTenantIdAndBranchIdAndSequenceDate(tenantId, branchId, today);
        for (ServiceSequence sequence : sequences) {
            if (serviceId != null && !Objects.equals(serviceId, sequence.getServiceId())) continue;
            serviceSequenceRepository.findSequenceForUpdate(
                    tenantId, branchId, sequence.getServiceId(), today
            ).filter(lockedSequence -> Objects.equals(lockedSequence.getId(), sequence.getId()))
                    .ifPresent(lockedSequence -> {
                        lockedSequence.setLastNumber(0);
                        serviceSequenceRepository.save(lockedSequence);
                    });
        }
    }
}
