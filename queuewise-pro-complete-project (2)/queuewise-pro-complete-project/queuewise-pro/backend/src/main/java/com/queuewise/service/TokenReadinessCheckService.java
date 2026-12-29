package com.queuewise.service;

import com.queuewise.entity.TokenReadinessCheck;
import com.queuewise.entity.ServiceEntity;
import com.queuewise.entity.Token;
import com.queuewise.repository.TokenReadinessCheckRepository;
import com.queuewise.repository.ServiceRepository;
import com.queuewise.repository.TokenRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;

@Service
public class TokenReadinessCheckService {

    @Autowired
    private TokenReadinessCheckRepository tokenReadinessCheckRepository;

    @Autowired
    private ServiceRepository serviceRepository;

    @Autowired
    private TokenRepository tokenRepository;

    @Autowired
    private ObjectMapper objectMapper;

    @Transactional(readOnly = true)
    public boolean hasMissingRequiredDocs(Token token) {
        ServiceEntity service = findService(token);
        List<String> required = splitDocuments(service.getRequiredDocs());
        if (required.isEmpty()) return false;
        List<TokenReadinessCheck> checks = tokenReadinessCheckRepository.findByTenantIdAndTokenId(token.getTenantId(), token.getId());
        Set<String> verified = checks.stream()
                .filter(check -> Boolean.TRUE.equals(check.getIsRequired()) && Boolean.TRUE.equals(check.getIsVerified()))
                .map(check -> normalize(check.getDocumentName()))
                .collect(Collectors.toSet());
        return required.stream().map(this::normalize).anyMatch(name -> !verified.contains(name));
    }

    @Transactional
    public boolean recordVisitorDocuments(Token token, Collection<String> providedDocuments) {
        ServiceEntity service = findService(token);
        List<String> required = splitDocuments(service.getRequiredDocs());
        List<String> optional = splitDocuments(service.getOptionalDocs());
        Set<String> allowed = java.util.stream.Stream.concat(required.stream(), optional.stream())
                .map(this::normalize)
                .collect(Collectors.toSet());
        Set<String> provided = providedDocuments == null
                ? Set.of()
                : providedDocuments.stream().filter(name -> name != null && !name.isBlank())
                        .map(this::normalize).collect(Collectors.toSet());
        if (!allowed.containsAll(provided)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Submitted document is not configured for this service");
        }

        tokenReadinessCheckRepository.deleteByTenantIdAndTokenId(token.getTenantId(), token.getId());
        List<TokenReadinessCheck> checks = new ArrayList<>();
        for (String document : required) checks.add(createVisitorCheck(token, document, true, provided));
        for (String document : optional) checks.add(createVisitorCheck(token, document, false, provided));
        tokenReadinessCheckRepository.saveAll(checks);
        return hasMissingRequiredDocs(token);
    }

    private TokenReadinessCheck createVisitorCheck(Token token, String document, boolean required, Set<String> provided) {
        boolean verified = provided.contains(normalize(document));
        TokenReadinessCheck check = new TokenReadinessCheck();
        check.setTenantId(token.getTenantId());
        check.setTokenId(token.getId());
        check.setServiceId(token.getServiceId());
        check.setDocumentName(document);
        check.setIsRequired(required);
        check.setIsVerified(verified);
        check.setVerifiedAt(verified ? LocalDateTime.now() : null);
        check.setRemarks("Visitor checklist");
        return check;
    }

    private ServiceEntity findService(Token token) {
        return serviceRepository.findByTenantIdAndBranchId(token.getTenantId(), token.getBranchId()).stream()
                .filter(service -> service.getId().equals(token.getServiceId()))
                .findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Service not found for token"));
    }

    private List<String> splitDocuments(String documents) {
        if (documents == null || documents.isBlank()) return List.of();
        String trimmed = documents.trim();
        if (trimmed.startsWith("[")) {
            try {
                return objectMapper.readValue(trimmed, new TypeReference<List<String>>() {})
                        .stream()
                        .filter(value -> value != null && !value.isBlank())
                        .map(String::trim)
                        .toList();
            } catch (JsonProcessingException ex) {
                throw new ResponseStatusException(
                        HttpStatus.INTERNAL_SERVER_ERROR,
                        "Configured service documents contain invalid JSON",
                        ex
                );
            }
        }
        return java.util.Arrays.stream(trimmed.split(","))
                .map(String::trim)
                .filter(value -> !value.isBlank())
                .toList();
    }

    private String normalize(String value) {
        return value.trim().toLowerCase(Locale.ROOT);
    }

    public TokenReadinessCheck insert(TokenReadinessCheck check) {
        return tokenReadinessCheckRepository.save(check);
    }

    public List<TokenReadinessCheck> insertmany(List<TokenReadinessCheck> checks) {
        return tokenReadinessCheckRepository.saveAll(checks);
    }

    public TokenReadinessCheck fetch(Long id) {
        return tokenReadinessCheckRepository.findById(id).orElse(null);
    }

    public List<TokenReadinessCheck> fetchall() {
        return tokenReadinessCheckRepository.findAll();
    }

    public TokenReadinessCheck update(Long id, TokenReadinessCheck check) {
        TokenReadinessCheck existing = tokenReadinessCheckRepository.findById(id).orElse(null);
        if (existing != null) {
            if (check.getDocumentName() != null) existing.setDocumentName(check.getDocumentName());
            if (check.getIsRequired() != null) existing.setIsRequired(check.getIsRequired());
            if (check.getIsVerified() != null) {
                existing.setIsVerified(check.getIsVerified());
                if (Boolean.TRUE.equals(check.getIsVerified()) && existing.getVerifiedAt() == null) {
                    existing.setVerifiedAt(LocalDateTime.now());
                }
            }
            if (check.getVerifiedByUserId() != null) existing.setVerifiedByUserId(check.getVerifiedByUserId());
            if (check.getRemarks() != null) existing.setRemarks(check.getRemarks());
            TokenReadinessCheck saved = tokenReadinessCheckRepository.save(existing);
            tokenRepository.findByTenantIdAndId(saved.getTenantId(), saved.getTokenId()).ifPresent(token -> {
                if (token.getArrivedAt() != null) {
                    token.setStatus(hasMissingRequiredDocs(token) ? "HOLD_DOCS" : "READY");
                    tokenRepository.save(token);
                }
            });
            return saved;
        }
        return null;
    }

    public TokenReadinessCheck delete(Long id) {
        TokenReadinessCheck existing = tokenReadinessCheckRepository.findById(id).orElse(null);
        if (existing != null) {
            tokenReadinessCheckRepository.deleteById(id);
            return existing;
        }
        return null;
    }
}
