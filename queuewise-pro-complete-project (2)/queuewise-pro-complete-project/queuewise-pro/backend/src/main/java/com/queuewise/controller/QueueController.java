package com.queuewise.controller;

import com.queuewise.entity.Token;
import com.queuewise.entity.Customer;
import com.queuewise.entity.Counter;
import com.queuewise.repository.CustomerRepository;
import com.queuewise.repository.CounterRepository;
import com.queuewise.repository.NotificationRepository;
import com.queuewise.repository.TokenRepository;
import com.queuewise.repository.WaitPredictionRepository;
import com.queuewise.service.WaitPredictionService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.ArrayList;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.Duration;
import java.time.LocalDateTime;

/**
 * DEVELOPER 3 - Live Queue Board Endpoint (/api/queue/branch/{branchId}/live)
 * LINKING NOTE: Uses tenantId & branchId from Dev 1.
 * FRONTEND LINK: Used by dev3-queue-tokens/api/queueApi.js (LiveQueueBoardPage & StaffConsolePage)
 */
@RestController
@RequestMapping("/api/queue")
public class QueueController {

    @Autowired
    private TokenRepository tokenRepository;

    @Autowired
    private CustomerRepository customerRepository;

    @Autowired
    private CounterRepository counterRepository;

    @Autowired
    private NotificationRepository notificationRepository;

    @Autowired
    private WaitPredictionRepository waitPredictionRepository;

    @Autowired
    private WaitPredictionService waitPredictionService;

    private static final List<String> ACTIVE_QUEUE_STATUSES = List.of(
            "BOOKED", "READY", "RECOVERY_QUEUED", "HOLD_DOCS",
            "CALLED", "SERVING", "IN_SERVICE", "NO_SHOW_GRACE"
    );

    @GetMapping("/branch/{branchId}/live")
    public ResponseEntity<?> getLiveQueue(
            @PathVariable("branchId") Long branchId,
            @RequestParam("tenantId") Long tenantId,
            @RequestParam(required = false) Long tokenId) {

        LocalDate today = LocalDate.now(ZoneId.systemDefault());
        List<Token> tokens = tokenRepository.findByTenantIdAndBranchIdOrderByIssuedAtAsc(tenantId, branchId)
                .stream()
                .filter(token -> {
                    LocalDate issuedDate = token.getIssuedAt() == null
                            ? null : token.getIssuedAt().toLocalDate();
                    boolean activeQueueToken = token.getStatus() != null
                            && ACTIVE_QUEUE_STATUSES.contains(token.getStatus().toUpperCase(java.util.Locale.ROOT));
                    if (issuedDate == null) return activeQueueToken;
                    if (issuedDate.isAfter(today)) return false;
                    if (issuedDate.equals(today)) return true;
                    return activeQueueToken && !issuedDate.isBefore(today.minusDays(1));
                })
                .toList();
        List<Counter> branchCounters = counterRepository.findByTenantIdAndBranchId(tenantId, branchId);
        Map<Long, String> counterLabels = branchCounters.stream()
                .collect(java.util.stream.Collectors.toMap(Counter::getId, Counter::getCounterLabel));
        Map<Long, Long> openCountersByService = branchCounters.stream()
                .filter(counter -> "OPEN".equalsIgnoreCase(counter.getStatus()))
                .collect(java.util.stream.Collectors.groupingBy(
                        Counter::getServiceId,
                        java.util.stream.Collectors.counting()
                ));
        Map<Long, String> maskedNames = customerRepository.findAllById(
                        tokens.stream().map(Token::getCustomerId).distinct().toList()
                ).stream()
                .filter(customer -> tenantId.equals(customer.getTenantId()))
                .collect(java.util.stream.Collectors.toMap(Customer::getId, this::maskName));

        long booked = tokens.stream().filter(t -> "BOOKED".equals(t.getStatus())).count();
        long ready = tokens.stream().filter(t -> "READY".equals(t.getStatus())).count();
        long called = tokens.stream().filter(t -> "CALLED".equals(t.getStatus())).count();
        long inService = tokens.stream().filter(t -> "IN_SERVICE".equals(t.getStatus())).count();
        long completed = tokens.stream().filter(t -> "COMPLETED".equals(t.getStatus())).count();
        long noShow = tokens.stream()
                .filter(token -> List.of("NO_SHOW", "NO_SHOW_GRACE", "EXPIRED_NO_SHOW").contains(token.getStatus()))
                .count();
        double averageServiceTime = tokens.stream()
                .filter(token -> "COMPLETED".equals(token.getStatus()))
                .map(token -> serviceMinutes(token.getServiceStartedAt(), token.getCompletedAt()))
                .filter(value -> value != null)
                .mapToDouble(Double::doubleValue)
                .average()
                .orElse(0);

        List<Map<String, Object>> queue = tokens.stream()
                .map(token -> {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("id", token.getId());
                    item.put("tokenNumber", token.getTokenNumber());
                    item.put("serviceId", token.getServiceId());
                    item.put("status", token.getStatus());
                    item.put("counterId", token.getCounterId());
                    item.put("counterLabel", token.getCounterId() == null ? null : counterLabels.get(token.getCounterId()));
                    item.put("priorityTier", token.getPriorityTier());
                    item.put("effectivePriorityScore", token.getEffectivePriorityScore());
                    item.put("source", token.getSource());
                    item.put("issuedAt", token.getIssuedAt());
                    item.put("arrivedAt", token.getArrivedAt());
                    item.put("graceExpiresAt", token.getGraceExpiresAt());
                    item.put("isRoamLocked", token.getIsRoamLocked());
                    item.put("roamUntil", token.getRoamUntil());
                    item.put("visitorNameMasked", maskedNames.get(token.getCustomerId()));
                    if (tokenId != null && tokenId.equals(token.getId())) {
                        waitPredictionRepository
                                .findTopByTenantIdAndTokenIdOrderByCalculatedAtDescIdDesc(tenantId, tokenId)
                                .ifPresent(prediction -> item.putAll(waitPredictionService.expectedWindow(prediction)));
                    }
                    return item;
                })
                .toList();

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("tenantId", tenantId);
        response.put("branchId", branchId);
        response.put("totalTokens", tokens.size());
        response.put("booked", booked);
        response.put("ready", ready);
        response.put("called", called);
        response.put("inService", inService);
        response.put("completed", completed);
        response.put("noShow", noShow);
        response.put("avgServiceTimeMins", Math.round(averageServiceTime * 10.0) / 10.0);
        response.put("tokens", queue);
        response.put("openCountersByService", openCountersByService);
        List<Map<String, Object>> notifications = new ArrayList<>();
        if (tokenId != null) {
            boolean tokenInScope = tokens.stream().anyMatch(token -> tokenId.equals(token.getId()));
            if (tokenInScope) {
                notificationRepository.findByTenantIdAndBranchIdAndTokenIdOrderByCreatedAtDesc(
                                tenantId, branchId, tokenId
                        ).stream()
                        .limit(10)
                        .forEach(notification -> {
                            Map<String, Object> item = new LinkedHashMap<>();
                            item.put("id", notification.getId());
                            item.put("tokenId", notification.getTokenId());
                            item.put("type", notification.getType());
                            item.put("title", notification.getTitle());
                            item.put("message", notification.getMessage());
                            item.put("createdAt", notification.getCreatedAt());
                            notifications.add(item);
                        });
            }
        }
        response.put("notifications", notifications);

        return ResponseEntity.ok(response);
    }

    private Double serviceMinutes(LocalDateTime startedAt, LocalDateTime completedAt) {
        if (startedAt == null || completedAt == null || completedAt.isBefore(startedAt)) return null;
        return Duration.between(startedAt, completedAt).toSeconds() / 60.0;
    }

    private String maskName(Customer customer) {
        String[] parts = customer.getFullName().trim().split("\\s+");
        return parts.length > 1 ? parts[0] + " " + parts[1].charAt(0) + "." : parts[0];
    }
}
