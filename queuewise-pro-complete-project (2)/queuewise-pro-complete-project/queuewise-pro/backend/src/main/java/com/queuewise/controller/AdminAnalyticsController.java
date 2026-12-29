package com.queuewise.controller;

import com.queuewise.entity.Branch;
import com.queuewise.entity.Counter;
import com.queuewise.entity.Customer;
import com.queuewise.entity.Token;
import com.queuewise.entity.TokenEvent;
import com.queuewise.repository.BranchRepository;
import com.queuewise.repository.CounterRepository;
import com.queuewise.repository.CustomerRepository;
import com.queuewise.repository.TokenEventRepository;
import com.queuewise.repository.TokenRepository;
import com.queuewise.security.TenantContext;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

@RestController
@RequestMapping("/api/admin/analytics")
@RequiredArgsConstructor
public class AdminAnalyticsController {

    private final BranchRepository branchRepository;
    private final CounterRepository counterRepository;
    private final TokenRepository tokenRepository;
    private final TokenEventRepository tokenEventRepository;
    private final CustomerRepository customerRepository;

    @GetMapping("/replay")
    public List<Map<String, Object>> replay(@RequestParam(required = false) Long branchId) {
        Long tenantId = TenantContext.getTenantId();
        Long selectedBranchId = resolveBranchId(tenantId, branchId);
        LocalDate today = LocalDate.now();
        List<TokenEvent> events = tokenEventRepository
                .findByTenantIdAndBranchIdAndCreatedAtGreaterThanEqualAndCreatedAtLessThan(
                        tenantId, selectedBranchId, today.atStartOfDay(), today.plusDays(1).atStartOfDay()
                ).stream()
                .sorted(Comparator.comparing(TokenEvent::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(TokenEvent::getId))
                .toList();
        List<Long> tokenIds = events.stream().map(TokenEvent::getTokenId).filter(Objects::nonNull).distinct().toList();
        Map<Long, Token> tokensById = tokenRepository.findAllById(tokenIds).stream()
                .filter(token -> tenantId.equals(token.getTenantId()) && selectedBranchId.equals(token.getBranchId()))
                .collect(java.util.stream.Collectors.toMap(Token::getId, token -> token));
        List<Long> customerIds = tokensById.values().stream().map(Token::getCustomerId).filter(Objects::nonNull).distinct().toList();
        Map<Long, Customer> customersById = customerRepository.findAllById(customerIds).stream()
                .filter(customer -> tenantId.equals(customer.getTenantId()))
                .collect(java.util.stream.Collectors.toMap(Customer::getId, customer -> customer));
        Map<Long, String> counterNames = counterRepository.findByTenantIdAndBranchId(tenantId, selectedBranchId).stream()
                .collect(java.util.stream.Collectors.toMap(
                        Counter::getId,
                        counter -> counter.getCounterLabel() == null ? "Counter " + counter.getId() : counter.getCounterLabel(),
                        (first, ignored) -> first
                ));

        Map<Long, String> currentStatuses = new LinkedHashMap<>();
        List<Map<String, Object>> timeline = new java.util.ArrayList<>();
        for (TokenEvent event : events) {
            currentStatuses.put(event.getTokenId(), event.getToStatus());
            Token token = tokensById.get(event.getTokenId());
            Customer customer = token == null ? null : customersById.get(token.getCustomerId());
            Map<String, Object> replayEvent = new LinkedHashMap<>();
            replayEvent.put("id", event.getId());
            replayEvent.put("eventType", event.getEventType());
            replayEvent.put("tokenId", event.getTokenId());
            replayEvent.put("tokenNumber", token == null ? null : token.getTokenNumber());
            replayEvent.put("visitorName", customer == null ? null : customer.getFullName());
            replayEvent.put("counterName", event.getCounterId() == null ? null : counterNames.get(event.getCounterId()));
            replayEvent.put("fromStatus", event.getFromStatus());
            replayEvent.put("toStatus", event.getToStatus());
            replayEvent.put("createdAt", event.getCreatedAt());
            replayEvent.put("waitingSnapshot", currentStatuses.values().stream()
                    .filter(status -> status != null
                            && ("READY".equalsIgnoreCase(status) || "RECOVERY_QUEUED".equalsIgnoreCase(status)))
                    .count());
            timeline.add(replayEvent);
        }
        return timeline;
    }

    @GetMapping("/ai-insights")
    public Map<String, Object> aiInsights(@RequestParam(required = false) Long branchId) {
        Long tenantId = TenantContext.getTenantId();
        Long selectedBranchId = resolveBranchId(tenantId, branchId);
        LocalDate today = LocalDate.now();
        List<Token> tokens = tokenRepository
                .findByTenantIdAndBranchIdAndIssuedAtGreaterThanEqualAndIssuedAtLessThanOrderByIssuedAtAsc(
                        tenantId, selectedBranchId, today.atStartOfDay(), today.plusDays(1).atStartOfDay()
                );
        List<Counter> counters = counterRepository.findByTenantIdAndBranchId(tenantId, selectedBranchId);
        long waiting = tokens.stream()
                .filter(token -> "READY".equalsIgnoreCase(token.getStatus())
                        || "RECOVERY_QUEUED".equalsIgnoreCase(token.getStatus()))
                .count();
        long holdDocs = tokens.stream().filter(token -> "HOLD_DOCS".equalsIgnoreCase(token.getStatus())).count();
        long openCounters = counters.stream().filter(counter -> "OPEN".equalsIgnoreCase(counter.getStatus())).count();
        Map.Entry<Integer, Long> peakHour = tokens.stream()
                .collect(java.util.stream.Collectors.groupingBy(
                        token -> token.getIssuedAt().getHour(),
                        java.util.stream.Collectors.counting()
                )).entrySet().stream()
                .max(Map.Entry.comparingByValue())
                .orElse(null);
        int recommendedCounters = Math.max(
                1,
                (int) Math.ceil(Math.max(waiting, peakHour == null ? 0 : peakHour.getValue()) / 4.0)
        );

        List<String> insights = new java.util.ArrayList<>();
        if (peakHour != null) {
            int hour = peakHour.getKey();
            String formattedHour = hour == 12 ? "12 PM" : hour > 12 ? (hour - 12) + " PM" : hour + " AM";
            insights.add("Peak traffic at " + formattedHour + " — keep "
                    + recommendedCounters + " counters open.");
        }
        if (!tokens.isEmpty() && holdDocs * 100.0 / tokens.size() >= 20) {
            insights.add("Many visitors are waiting on document verification. Review the required-document checklist.");
        }
        if (waiting > Math.max(1, openCounters) * 4) {
            insights.add("Queue congestion detected. Consider opening another counter.");
        }
        if (insights.isEmpty()) insights.add("Queue flow is balanced across the currently open counters.");

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("branchId", selectedBranchId);
        response.put("totalTokens", tokens.size());
        response.put("waitingReady", waiting);
        response.put("holdDocsCount", holdDocs);
        response.put("openCounters", openCounters);
        response.put("recommendedCounters", recommendedCounters);
        response.put("insights", insights);
        return response;
    }

    private Long resolveBranchId(Long tenantId, Long requestedBranchId) {
        List<Branch> branches = branchRepository.findByTenant_Id(tenantId);
        if (requestedBranchId != null && branches.stream().anyMatch(branch ->
                Objects.equals(requestedBranchId, branch.getId())
                        && Boolean.TRUE.equals(branch.getIsActive()))) {
            return requestedBranchId;
        }
        return branches.stream()
                .filter(branch -> Boolean.TRUE.equals(branch.getIsActive()))
                .map(Branch::getId)
                .findFirst()
                .orElseGet(() -> branches.stream().map(Branch::getId).findFirst().orElse(0L));
    }
}
