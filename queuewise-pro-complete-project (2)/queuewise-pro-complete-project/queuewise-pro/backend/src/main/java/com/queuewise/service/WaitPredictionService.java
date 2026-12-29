package com.queuewise.service;

import com.queuewise.entity.Token;
import com.queuewise.entity.WaitPrediction;
import com.queuewise.entity.ServiceEntity;
import com.queuewise.entity.Branch;
import com.queuewise.repository.BranchRepository;
import com.queuewise.repository.ServiceRepository;
import com.queuewise.repository.CounterRepository;
import com.queuewise.repository.TokenRepository;
import com.queuewise.repository.WaitPredictionRepository;
import com.queuewise.websocket.QueueWebSocketPublisher;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@Service
public class WaitPredictionService {

    private static final int MAX_CONFIDENCE_SAMPLES = 20;
    private static final List<String> ACTIVE_STATUSES = List.of(
            "SERVING", "IN_SERVICE", "CALLED", "READY", "RECOVERY_QUEUED", "BOOKED"
    );

    @Autowired
    private WaitPredictionRepository waitPredictionRepository;

    @Autowired
    private TokenRepository tokenRepository;

    @Autowired
    private ServiceRepository serviceRepository;

    @Autowired
    private BranchRepository branchRepository;

    @Autowired
    private CounterRepository counterRepository;

    @Autowired
    private QueueWebSocketPublisher queueWebSocketPublisher;

    public WaitPrediction insert(WaitPrediction waitPrediction) {
        if (waitPrediction.getCalculatedAt() == null) {
            waitPrediction.setCalculatedAt(LocalDateTime.now());
        }
        return waitPredictionRepository.save(waitPrediction);
    }

    public List<WaitPrediction> insertmany(List<WaitPrediction> waitPredictions) {
        waitPredictions.forEach(w -> {
            if (w.getCalculatedAt() == null) w.setCalculatedAt(LocalDateTime.now());
        });
        return waitPredictionRepository.saveAll(waitPredictions);
    }

    public List<WaitPrediction> fetch() {
        return waitPredictionRepository.findAll();
    }

    public WaitPrediction fetchbyid(Long id) {
        return waitPredictionRepository.findById(id).orElse(null);
    }

    public WaitPrediction update(Long id, WaitPrediction w) {
        WaitPrediction existing = waitPredictionRepository.findById(id).orElse(null);
        if (existing != null) {
            if (w.getTenantId() != null) existing.setTenantId(w.getTenantId());
            if (w.getBranchId() != null) existing.setBranchId(w.getBranchId());
            if (w.getTokenId() != null) existing.setTokenId(w.getTokenId());
            if (w.getServiceId() != null) existing.setServiceId(w.getServiceId());
            if (w.getPredictedWaitMinutes() != null) existing.setPredictedWaitMinutes(w.getPredictedWaitMinutes());
            if (w.getWindowStartMinutes() != null) existing.setWindowStartMinutes(w.getWindowStartMinutes());
            if (w.getWindowEndMinutes() != null) existing.setWindowEndMinutes(w.getWindowEndMinutes());
            if (w.getConfidencePct() != null) existing.setConfidencePct(w.getConfidencePct());
            if (w.getEmaServiceMinutes() != null) existing.setEmaServiceMinutes(w.getEmaServiceMinutes());
            return waitPredictionRepository.save(existing);
        }
        return null;
    }

    public String deletebyid(Long id) {
        if (waitPredictionRepository.existsById(id)) {
            waitPredictionRepository.deleteById(id);
            return "deleted successfully";
        }
        return "id not found";
    }

    @Transactional
    public WaitPrediction calculateWaitTime(Long tenantId, Long tokenId) {
        Token token = tokenRepository
                .findByTenantIdAndId(tenantId, tokenId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Token not found"));

        recalculateAllActivePredictions(tenantId, token.getBranchId(), token.getServiceId());
        if (!ACTIVE_STATUSES.contains(token.getStatus().toUpperCase(Locale.ROOT))) {
            return createInactivePrediction(token);
        }
        return waitPredictionRepository
                .findTopByTenantIdAndTokenIdOrderByCalculatedAtDescIdDesc(tenantId, tokenId)
                .orElseGet(() -> createInactivePrediction(token));
    }

    @Transactional
    public void recalculateAllActivePredictions(Long tenantId, Long branchId, Long serviceId) {
        ZoneId zoneId = ZoneId.systemDefault();
        LocalDateTime now = LocalDateTime.now(zoneId);
        LocalDate today = now.toLocalDate();
        LocalDate tomorrow = today.plusDays(1);
        ServiceEntity service = serviceRepository.findById(serviceId)
                .filter(item -> tenantId.equals(item.getTenantId())
                        && branchId.equals(item.getBranchId()))
                .orElse(null);
        int openCounterCount = (int) counterRepository.findByTenantIdAndBranchId(tenantId, branchId).stream()
                .filter(counter -> serviceId.equals(counter.getServiceId()))
                .filter(counter -> "OPEN".equalsIgnoreCase(counter.getStatus()))
                .count();
        for (LocalDate queueDate : List.of(today, tomorrow)) {
            List<Token> dayTokens = tokenRepository
                    .findByTenantIdAndBranchIdAndIssuedAtGreaterThanEqualAndIssuedAtLessThanOrderByIssuedAtAsc(
                            tenantId,
                            branchId,
                            queueDate.atStartOfDay(),
                            queueDate.plusDays(1).atStartOfDay()
                    );
            List<Token> activeTokens = dayTokens.stream()
                    .filter(token -> token.getIssuedAt() != null
                            && token.getIssuedAt().toLocalDate().equals(queueDate))
                    .filter(token -> serviceId.equals(token.getServiceId()))
                    .filter(token -> ACTIVE_STATUSES.contains(token.getStatus().toUpperCase(Locale.ROOT)))
                    .sorted(dispatchOrder())
                    .toList();
            if (activeTokens.isEmpty()) continue;

            Branch branch = queueDate.equals(today)
                    ? null : branchRepository.findById(branchId).orElse(null);
            int avgMins = service != null
                    && service.getAvgServiceMins() != null && service.getAvgServiceMins() > 0
                    ? service.getAvgServiceMins() : 5;
            int openCounters = Math.max(1, openCounterCount);
            LocalTime serviceOpenTime = service == null ? null : service.getServiceOpenTime();
            LocalTime anchorTime = queueDate.equals(today)
                    ? now.toLocalTime()
                    : serviceOpenTime != null
                            ? serviceOpenTime
                            : branch != null && branch.getOpenTime() != null
                                    ? branch.getOpenTime() : LocalTime.of(9, 0);
            LocalDateTime calculatedAt = LocalDateTime.of(queueDate, anchorTime);
            BigDecimal confidencePct = confidencePct(dayTokens, serviceId);
            BigDecimal configuredAverage = BigDecimal.valueOf(avgMins).setScale(2, RoundingMode.HALF_UP);
            for (int index = 0; index < activeTokens.size(); index++) {
                int startOffset = (int) Math.ceil((double) index * avgMins / openCounters);
                WaitPrediction prediction = new WaitPrediction();
                prediction.setTenantId(tenantId);
                prediction.setBranchId(branchId);
                prediction.setTokenId(activeTokens.get(index).getId());
                prediction.setServiceId(serviceId);
                prediction.setPredictedWaitMinutes(startOffset);
                prediction.setWindowStartMinutes(startOffset);
                prediction.setWindowEndMinutes(startOffset + avgMins);
                prediction.setConfidencePct(confidencePct);
                prediction.setEmaServiceMinutes(configuredAverage);
                prediction.setCalculatedAt(calculatedAt);
                waitPredictionRepository.save(prediction);
            }
            queueWebSocketPublisher.publishBranchUpdate(
                    tenantId,
                    branchId,
                    "PREDICTIONS_RECALCULATED",
                    Map.of("serviceId", serviceId, "queueDate", queueDate, "calculatedAt", calculatedAt)
            );
        }
    }

    public void refreshActivePredictions(Long tenantId, Long branchId, Long serviceId) {
        recalculateAllActivePredictions(tenantId, branchId, serviceId);
    }

    public Map<String, Object> expectedWindow(WaitPrediction prediction) {
        int waitMinutes = Math.max(0, prediction.getPredictedWaitMinutes());
        LocalTime anchor = prediction.getCalculatedAt() == null
                ? LocalTime.now(ZoneId.systemDefault())
                : prediction.getCalculatedAt().toLocalTime();
        LocalTime expectedStart = anchor.plusMinutes(prediction.getWindowStartMinutes());
        LocalTime expectedEnd = anchor.plusMinutes(prediction.getWindowEndMinutes());
        return Map.of(
                "estimatedWaitMins", waitMinutes,
                "expectedStart", expectedStart,
                "expectedEnd", expectedEnd
        );
    }

    private WaitPrediction createInactivePrediction(Token token) {
        ServiceEntity service = serviceRepository.findById(token.getServiceId())
                .filter(item -> token.getTenantId().equals(item.getTenantId())
                        && token.getBranchId().equals(item.getBranchId()))
                .orElse(null);
        int avgMins = service != null
                && service.getAvgServiceMins() != null && service.getAvgServiceMins() > 0
                ? service.getAvgServiceMins()
                : 5;
        WaitPrediction prediction = new WaitPrediction();
        prediction.setTenantId(token.getTenantId());
        prediction.setBranchId(token.getBranchId());
        prediction.setTokenId(token.getId());
        prediction.setServiceId(token.getServiceId());
        prediction.setPredictedWaitMinutes(0);
        prediction.setWindowStartMinutes(0);
        prediction.setWindowEndMinutes(avgMins);
        prediction.setConfidencePct(BigDecimal.valueOf(72).setScale(2, RoundingMode.HALF_UP));
        prediction.setEmaServiceMinutes(BigDecimal.valueOf(avgMins).setScale(2, RoundingMode.HALF_UP));
        LocalDate queueDate = token.getIssuedAt() == null
                ? LocalDate.now(ZoneId.systemDefault()) : token.getIssuedAt().toLocalDate();
        Branch branch = branchRepository.findById(token.getBranchId()).orElse(null);
        LocalTime serviceOpenTime = service == null ? null : service.getServiceOpenTime();
        LocalTime anchor = queueDate.isAfter(LocalDate.now(ZoneId.systemDefault()))
                ? serviceOpenTime != null
                        ? serviceOpenTime
                        : branch != null && branch.getOpenTime() != null
                                ? branch.getOpenTime() : LocalTime.of(9, 0)
                : LocalTime.now(ZoneId.systemDefault());
        prediction.setCalculatedAt(LocalDateTime.of(queueDate, anchor));
        return waitPredictionRepository.save(prediction);
    }

    private Comparator<Token> dispatchOrder() {
        return Comparator
                .comparingInt((Token token) -> isCalledOrServing(token.getStatus()) ? 0 : 1)
                .thenComparing(Comparator.comparingInt(Token::getEffectivePriorityScore).reversed())
                .thenComparingInt(this::sequenceNumber)
                .thenComparing(Token::getIssuedAt)
                .thenComparing(Token::getId);
    }

    private boolean isCalledOrServing(String status) {
        return "SERVING".equalsIgnoreCase(status)
                || "IN_SERVICE".equalsIgnoreCase(status)
                || "CALLED".equalsIgnoreCase(status);
    }

    private int sequenceNumber(Token token) {
        String tokenNumber = token.getTokenNumber();
        if (tokenNumber == null) return Integer.MAX_VALUE;
        int separator = tokenNumber.lastIndexOf('-');
        if (separator < 0 || separator == tokenNumber.length() - 1) return Integer.MAX_VALUE;
        try {
            return Integer.parseInt(tokenNumber.substring(separator + 1));
        } catch (NumberFormatException ignored) {
            return Integer.MAX_VALUE;
        }
    }

    private BigDecimal confidencePct(List<Token> dayTokens, Long serviceId) {
        long completedSamples = dayTokens.stream()
                .filter(token -> serviceId.equals(token.getServiceId()))
                .filter(token -> "COMPLETED".equalsIgnoreCase(token.getStatus()))
                .filter(token -> token.getServiceStartedAt() != null && token.getCompletedAt() != null)
                .filter(token -> token.getCompletedAt().isAfter(token.getServiceStartedAt()))
                .limit(MAX_CONFIDENCE_SAMPLES)
                .count();
        return BigDecimal.valueOf(Math.min(95.0, 72.0 + completedSamples * 4.6))
                .setScale(2, RoundingMode.HALF_UP);
    }
}
