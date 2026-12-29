package com.queuewise.controller;

import com.queuewise.entity.Counter;
import com.queuewise.entity.Feedback;
import com.queuewise.entity.Branch;
import com.queuewise.entity.ServiceEntity;
import com.queuewise.entity.Token;
import com.queuewise.entity.TokenEvent;
import com.queuewise.repository.BranchRepository;
import com.queuewise.repository.CounterRepository;
import com.queuewise.repository.FeedbackRepository;
import com.queuewise.repository.ServiceRepository;
import com.queuewise.repository.TokenEventRepository;
import com.queuewise.repository.TokenRepository;
import com.queuewise.security.TenantContext;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@RestController
@RequestMapping("/api/admin/analytics")
@RequiredArgsConstructor
public class LiveAnalyticsController {

    private final TokenRepository tokenRepository;
    private final CounterRepository counterRepository;
    private final FeedbackRepository feedbackRepository;
    private final BranchRepository branchRepository;
    private final ServiceRepository serviceRepository;
    private final TokenEventRepository tokenEventRepository;

    public Map<String, Object> dashboard(Long branchId) {
        return dashboard(branchId, null, null, null, null, null);
    }

    @GetMapping("/dashboard")
    public Map<String, Object> dashboard(
            @RequestParam(required = false) Long branchId,
            @RequestParam(required = false) String period,
            @RequestParam(required = false) LocalDate date,
            @RequestParam(required = false) String month,
            @RequestParam(required = false) LocalDate startDate,
            @RequestParam(required = false) LocalDate endDate) {
        Long tenantId = TenantContext.getTenantId();
        Long selectedBranchId = resolveBranchId(tenantId, branchId);
        AnalyticsWindow window = resolveWindow(period, date, month, startDate, endDate);
        LocalDateTime start = window.startDate().atStartOfDay();
        LocalDateTime end = window.endDateExclusive().atStartOfDay();

        List<Token> tokens = tokenRepository
                .findByTenantIdAndBranchIdAndIssuedAtGreaterThanEqualAndIssuedAtLessThanOrderByIssuedAtAsc(
                        tenantId, selectedBranchId, start, end
                );
        List<ServiceEntity> services = serviceRepository.findByTenantIdAndBranchId(tenantId, selectedBranchId);
        List<TokenEvent> events = tokenEventRepository
                .findByTenantIdAndBranchIdAndCreatedAtGreaterThanEqualAndCreatedAtLessThan(
                        tenantId, selectedBranchId, start, end
                );
        List<Feedback> feedback = feedbackRepository
                .findByTenantIdAndBranchIdAndCreatedAtGreaterThanEqualAndCreatedAtLessThan(
                        tenantId, selectedBranchId, start, end
                );
        List<Map<String, Object>> dailyTrend = loadDailyTrend(tenantId, selectedBranchId);
        List<Counter> allCounters = counterRepository.findByTenantIdAndBranchId(tenantId, selectedBranchId);
        List<Counter> counters = allCounters.stream()
                .filter(counter -> "OPEN".equalsIgnoreCase(counter.getStatus()))
                .toList();

        long completed = countStatus(tokens, "COMPLETED");
        long waiting = tokens.stream()
                .filter(token -> isStatus(token, "READY", "RECOVERY_QUEUED"))
                .count();
        long booked = countStatus(tokens, "BOOKED");
        long noShowCount = tokens.stream()
                .filter(token -> isStatus(token, "NO_SHOW", "NO_SHOW_GRACE", "EXPIRED_NO_SHOW"))
                .count();
        long cancelledCount = countStatus(tokens, "CANCELLED");
        double averageServiceTime = tokens.stream()
                .filter(token -> isStatus(token, "COMPLETED"))
                .map(this::handlingMinutes)
                .filter(value -> value != null)
                .mapToDouble(Double::doubleValue)
                .average()
                .orElse(0);
        long calledCount = tokens.stream().filter(this::hasBeenCalled).count();

        List<Double> completedWaits = tokens.stream()
                .filter(token -> "COMPLETED".equalsIgnoreCase(token.getStatus()))
                .map(this::waitMinutes)
                .filter(value -> value != null)
                .toList();
        double averageWait = average(completedWaits);
        Map<Long, List<Double>> waitsByService = new HashMap<>();
        for (Token token : tokens) {
            if (!"COMPLETED".equalsIgnoreCase(token.getStatus())) continue;
            Double wait = waitMinutes(token);
            if (wait != null) waitsByService.computeIfAbsent(token.getServiceId(), ignored -> new ArrayList<>()).add(wait);
        }
        double fairnessIndex = jainsFairnessIndex(waitsByService);
        double abandonmentRate = (cancelledCount + noShowCount) * 100.0 / Math.max(1, tokens.size());
        double queueLoadPerCounter = waiting / (double) Math.max(1, counters.size());
        double queueHealth = Math.max(0, Math.min(100, 100 - queueLoadPerCounter * 10 - booked * 2));
        double csatAverage = feedback.stream()
                .map(Feedback::getRating)
                .filter(rating -> rating != null)
                .mapToInt(Integer::intValue)
                .average()
                .orElse(0);

        Map<Long, List<Token>> tokensByService = new HashMap<>();
        for (Token token : tokens) {
            tokensByService.computeIfAbsent(token.getServiceId(), ignored -> new ArrayList<>()).add(token);
        }
        List<Map<String, Object>> serviceBreakdown = new ArrayList<>();
        long totalServiceCapacity = 0;
        long totalCapacityOccupied = 0;
        long totalCapacityRemaining = 0;
        for (ServiceEntity service : services) {
            List<Token> serviceTokens = tokensByService.getOrDefault(service.getId(), List.of());
            long serviceIssued = serviceTokens.size();
            long serviceCancelled = serviceTokens.stream().filter(token -> isStatus(token, "CANCELLED")).count();
            long occupied = serviceTokens.stream()
                    .filter(token -> token.getCapacityResetAt() == null)
                    .filter(token -> !isStatus(token, "CANCELLED"))
                    .count();
            long capacity = service.getDailyCapacity() == null ? 500 : Math.max(0, service.getDailyCapacity());
            long remaining = Math.max(0, capacity - occupied);
            long serviceCompleted = serviceTokens.stream().filter(token -> isStatus(token, "COMPLETED")).count();
            long serviceWaiting = serviceTokens.stream()
                    .filter(token -> isStatus(token, "READY", "RECOVERY_QUEUED"))
                    .count();
            double serviceAverageWait = serviceTokens.stream()
                    .filter(token -> isStatus(token, "COMPLETED"))
                    .map(this::waitMinutes)
                    .filter(value -> value != null)
                    .mapToDouble(Double::doubleValue)
                    .average()
                    .orElse(0);
            double serviceAverageHandling = serviceTokens.stream()
                    .filter(token -> isStatus(token, "COMPLETED"))
                    .map(this::handlingMinutes)
                    .filter(value -> value != null)
                    .mapToDouble(Double::doubleValue)
                    .average()
                    .orElse(0);
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("serviceId", service.getId());
            item.put("serviceName", service.getServiceName());
            item.put("serviceCode", service.getServiceCode());
            item.put("isActive", service.getIsActive());
            item.put("dailyCapacity", capacity);
            item.put("issuedToday", serviceIssued);
            item.put("cancelledToday", serviceCancelled);
            item.put("capacityOccupied", occupied);
            item.put("capacityRemaining", remaining);
            item.put("remainingCapacity", remaining);
            item.put("capacityUtilizationPct", capacity == 0 ? 0 : round(occupied * 100.0 / capacity, 1));
            item.put("avgServiceMins", service.getAvgServiceMins() == null ? 0 : service.getAvgServiceMins());
            item.put("completedToday", serviceCompleted);
            item.put("activeWaitingCount", serviceWaiting);
            item.put("avgWaitMins", round(serviceAverageWait, 1));
            item.put("avgHandlingMins", round(serviceAverageHandling, 1));
            serviceBreakdown.add(item);
            totalServiceCapacity += capacity;
            totalCapacityOccupied += occupied;
            totalCapacityRemaining += remaining;
        }

        int firstHour = 9;
        int lastHour = 18;
        Map<Integer, List<Token>> byHour = new HashMap<>();
        for (Token token : tokens) {
            byHour.computeIfAbsent(token.getIssuedAt().getHour(), ignored -> new ArrayList<>()).add(token);
        }
        Map<Integer, List<TokenEvent>> eventsByHour = new HashMap<>();
        Map<String, Long> eventTypeBreakdown = new LinkedHashMap<>();
        for (TokenEvent event : events) {
            if (event.getCreatedAt() == null) continue;
            eventsByHour.computeIfAbsent(event.getCreatedAt().getHour(), ignored -> new ArrayList<>()).add(event);
            String type = event.getEventType() == null ? "UNKNOWN" : event.getEventType().toUpperCase(Locale.ROOT);
            eventTypeBreakdown.merge(type, 1L, Long::sum);
        }
        List<Map<String, Object>> hourlyHeatmap = new ArrayList<>();
        for (int hour = firstHour; hour <= lastHour; hour++) {
            List<Token> hourTokens = byHour.getOrDefault(hour, List.of());
            double hourWait = hourTokens.stream()
                    .filter(token -> isStatus(token, "COMPLETED"))
                    .map(this::waitMinutes)
                    .filter(value -> value != null)
                    .mapToDouble(Double::doubleValue)
                    .average()
                    .orElse(0);
            long hourCompleted = hourTokens.stream().filter(token -> isStatus(token, "COMPLETED")).count();
            long hourCancelled = hourTokens.stream().filter(token -> isStatus(token, "CANCELLED")).count();
            long hourWaiting = hourTokens.stream().filter(token -> isStatus(token, "READY", "RECOVERY_QUEUED")).count();
            Map<String, Object> hourMetric = new LinkedHashMap<>();
            hourMetric.put("hour", hour);
            hourMetric.put("tokenCount", hourTokens.size());
            hourMetric.put("count", hourTokens.size());
            hourMetric.put("issuedCount", hourTokens.size());
            hourMetric.put("completedCount", hourCompleted);
            hourMetric.put("cancelledCount", hourCancelled);
            hourMetric.put("activeWaitingCount", hourWaiting);
            hourMetric.put("completionRatePct", hourTokens.isEmpty() ? 0 : round(hourCompleted * 100.0 / hourTokens.size(), 1));
            hourMetric.put("eventCount", eventsByHour.getOrDefault(hour, List.of()).size());
            hourMetric.put("avgWaitMins", round(hourWait, 1));
            hourlyHeatmap.add(hourMetric);
        }

        Map<String, Long> channelBreakdown = tokens.stream()
                .collect(LinkedHashMap::new, (result, token) -> {
                    String source = token.getSource() == null ? "UNKNOWN" : token.getSource().toUpperCase(Locale.ROOT);
                    result.merge(source, 1L, Long::sum);
                }, LinkedHashMap::putAll);

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("tenantId", tenantId);
        response.put("branchId", selectedBranchId);
        response.put("selectedPeriod", window.selectedPeriod());
        response.put("startDate", window.startDate().toString());
        response.put("endDate", window.endDateExclusive().minusDays(1).toString());
        response.put("totalIssuedCount", tokens.size());
        response.put("completedCount", completed);
        response.put("calledCount", calledCount);
        response.put("averageServiceTimeMins", round(averageServiceTime, 1));
        response.put("totalIssuedToday", tokens.size());
        response.put("completedToday", completed);
        response.put("completionRatePct", round(completed * 100.0 / Math.max(1, tokens.size()), 1));
        response.put("activeWaitingCount", waiting);
        response.put("bookedEnRouteCount", booked);
        response.put("noShowCount", noShowCount);
        response.put("cancelledCount", cancelledCount);
        response.put("avgWaitMins", round(averageWait, 1));
        response.put("abandonmentRatePct", round(abandonmentRate, 1));
        response.put("fairnessIndex", round(fairnessIndex, 3));
        response.put("queueHealthScore", round(queueHealth, 1));
        response.put("csatAvgRating", round(csatAverage, 2));
        response.put("openCountersCount", counters.size());
        response.put("hourlyHeatmap", hourlyHeatmap);
        response.put("dailyTrend", dailyTrend);
        response.put("tokenHistory", tokenHistory(tokens, services));
        response.put("channelBreakdown", channelBreakdown);
        response.put("serviceBreakdown", serviceBreakdown);
        response.put("capacity", Map.of(
                "dailyCapacity", totalServiceCapacity,
                "occupiedToday", totalCapacityOccupied,
                "remainingToday", totalCapacityRemaining,
                "utilizationPct", totalServiceCapacity == 0 ? 0 : round(totalCapacityOccupied * 100.0 / totalServiceCapacity, 1)
        ));
        response.put("eventCountToday", events.size());
        response.put("eventCount", events.size());
        response.put("eventTypeBreakdown", eventTypeBreakdown);
        response.put("counterBreakdown", allCounters.stream().map(counter -> {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("counterId", counter.getId());
            item.put("counterName", counter.getCounterLabel());
            item.put("serviceId", counter.getServiceId());
            item.put("status", counter.getStatus());
            item.put("currentTokenId", counter.getCurrentTokenId());
            return item;
        }).toList());
        return response;
    }

    private AnalyticsWindow resolveWindow(
            String period,
            LocalDate date,
            String month,
            LocalDate requestedStartDate,
            LocalDate requestedEndDate) {
        LocalDate today = LocalDate.now();
        if (date != null) {
            return new AnalyticsWindow(date, date.plusDays(1), "CUSTOM");
        }
        if (month != null && !month.isBlank()) {
            try {
                YearMonth selectedMonth = YearMonth.parse(month.trim());
                return new AnalyticsWindow(
                        selectedMonth.atDay(1),
                        selectedMonth.plusMonths(1).atDay(1),
                        "CUSTOM_MONTH"
                );
            } catch (java.time.DateTimeException exception) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "month must use YYYY-MM format");
            }
        }
        if (requestedStartDate != null || requestedEndDate != null) {
            LocalDate start = requestedStartDate != null ? requestedStartDate
                    : requestedEndDate != null ? requestedEndDate : today;
            LocalDate inclusiveEnd = requestedEndDate != null ? requestedEndDate : start;
            if (inclusiveEnd.isBefore(start)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "endDate must not be before startDate");
            }
            return new AnalyticsWindow(start, inclusiveEnd.plusDays(1), "CUSTOM");
        }

        String selectedPeriod = period == null || period.isBlank()
                ? "TODAY" : period.trim().toUpperCase(Locale.ROOT);
        return switch (selectedPeriod) {
            case "TODAY" -> new AnalyticsWindow(today, today.plusDays(1), "TODAY");
            case "YESTERDAY" -> new AnalyticsWindow(today.minusDays(1), today, "YESTERDAY");
            case "LAST_7_DAYS" -> new AnalyticsWindow(today.minusDays(6), today.plusDays(1), "LAST_7_DAYS");
            case "THIS_MONTH" -> new AnalyticsWindow(today.withDayOfMonth(1), today.plusDays(1), "THIS_MONTH");
            case "ALL" -> new AnalyticsWindow(LocalDate.of(1000, 1, 1), today.plusDays(1), "ALL");
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported analytics period");
        };
    }

    private List<Map<String, Object>> loadDailyTrend(Long tenantId, Long branchId) {
        LocalDate today = LocalDate.now();
        LocalDate startDate = today.minusDays(6);
        LocalDateTime start = startDate.atStartOfDay();
        LocalDateTime end = today.plusDays(1).atStartOfDay();
        List<Token> trendTokens = tokenRepository
                .findByTenantIdAndBranchIdAndIssuedAtGreaterThanEqualAndIssuedAtLessThanOrderByIssuedAtAsc(
                        tenantId, branchId, start, end
                );
        List<Feedback> trendFeedback = feedbackRepository
                .findByTenantIdAndBranchIdAndCreatedAtGreaterThanEqualAndCreatedAtLessThan(
                        tenantId, branchId, start, end
                );
        List<Map<String, Object>> trend = new ArrayList<>();
        for (LocalDate day = startDate; !day.isAfter(today); day = day.plusDays(1)) {
            LocalDate trendDay = day;
            List<Token> dayTokens = trendTokens.stream()
                    .filter(token -> token.getIssuedAt() != null && token.getIssuedAt().toLocalDate().equals(trendDay))
                    .toList();
            List<Double> waits = dayTokens.stream()
                    .filter(token -> isStatus(token, "COMPLETED"))
                    .map(this::waitMinutes)
                    .filter(value -> value != null)
                    .toList();
            double csat = trendFeedback.stream()
                    .filter(item -> item.getCreatedAt() != null && item.getCreatedAt().toLocalDate().equals(trendDay))
                    .map(Feedback::getRating)
                    .filter(rating -> rating != null)
                    .mapToInt(Integer::intValue)
                    .average()
                    .orElse(0);
            long completedCount = countStatus(dayTokens, "COMPLETED");
            double averageServiceTime = dayTokens.stream()
                    .filter(token -> isStatus(token, "COMPLETED"))
                    .map(this::handlingMinutes)
                    .filter(value -> value != null)
                    .mapToDouble(Double::doubleValue)
                    .average()
                    .orElse(0);
            long calledCount = dayTokens.stream().filter(this::hasBeenCalled).count();
            Map<String, Object> metric = new LinkedHashMap<>();
            metric.put("date", day.toString());
            metric.put("issuedCount", dayTokens.size());
            metric.put("calledCount", calledCount);
            metric.put("completedCount", completedCount);
            metric.put("completionRatePct", round(completedCount * 100.0 / Math.max(1, dayTokens.size()), 1));
            metric.put("noShowCount", dayTokens.stream()
                    .filter(token -> isStatus(token, "NO_SHOW", "NO_SHOW_GRACE", "EXPIRED_NO_SHOW")).count());
            metric.put("cancelledCount", countStatus(dayTokens, "CANCELLED"));
            metric.put("avgWaitMins", round(average(waits), 1));
            metric.put("avgServiceTimeMins", round(averageServiceTime, 1));
            metric.put("csatAvgRating", round(csat, 2));
            trend.add(metric);
        }
        return trend;
    }

    private record AnalyticsWindow(LocalDate startDate, LocalDate endDateExclusive, String selectedPeriod) {
    }

    private boolean hasBeenCalled(Token token) {
        return token.getCalledAt() != null
                || isStatus(token, "COMPLETED", "SERVING", "CALLED");
    }

    private List<Map<String, Object>> tokenHistory(List<Token> tokens, List<ServiceEntity> services) {
        Map<Long, String> serviceNames = new HashMap<>();
        for (ServiceEntity service : services) {
            serviceNames.put(service.getId(), service.getServiceName());
        }
        return tokens.stream()
                .sorted((left, right) -> {
                    LocalDateTime leftIssued = left.getIssuedAt();
                    LocalDateTime rightIssued = right.getIssuedAt();
                    if (leftIssued == null) return rightIssued == null ? 0 : 1;
                    if (rightIssued == null) return -1;
                    return rightIssued.compareTo(leftIssued);
                })
                .limit(100)
                .map(token -> {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("tokenNumber", token.getTokenNumber());
                    item.put("serviceName", serviceNames.getOrDefault(token.getServiceId(), "Unknown service"));
                    item.put("source", token.getSource());
                    item.put("status", token.getStatus());
                    item.put("issuedAt", token.getIssuedAt());
                    item.put("calledAt", token.getCalledAt());
                    item.put("completedAt", token.getCompletedAt());
                    item.put("waitMins", waitMinutes(token));
                    item.put("serviceMins", handlingMinutes(token));
                    return item;
                })
                .toList();
    }

    private Long resolveBranchId(Long tenantId, Long requestedBranchId) {
        List<Branch> branches = branchRepository.findByTenant_Id(tenantId);
        if (requestedBranchId != null && branches.stream().anyMatch(branch ->
                requestedBranchId.equals(branch.getId()) && Boolean.TRUE.equals(branch.getIsActive()))) {
            return requestedBranchId;
        }
        return branches.stream()
                .filter(branch -> Boolean.TRUE.equals(branch.getIsActive()))
                .map(Branch::getId)
                .findFirst()
                .orElseGet(() -> branches.stream().map(Branch::getId).findFirst().orElse(0L));
    }

    private long countStatus(List<Token> tokens, String status) {
        return tokens.stream().filter(token -> status.equalsIgnoreCase(token.getStatus())).count();
    }

    private boolean isStatus(Token token, String... statuses) {
        if (token.getStatus() == null) return false;
        for (String status : statuses) {
            if (status.equalsIgnoreCase(token.getStatus())) return true;
        }
        return false;
    }

    private Double waitMinutes(Token token) {
        LocalDateTime started = token.getServiceStartedAt();
        LocalDateTime arrived = token.getArrivedAt() == null ? token.getIssuedAt() : token.getArrivedAt();
        if (started == null || arrived == null || started.isBefore(arrived)) return null;
        return Duration.between(arrived, started).toSeconds() / 60.0;
    }

    private Double handlingMinutes(Token token) {
        LocalDateTime started = token.getServiceStartedAt();
        if (started == null) started = token.getCalledAt();
        LocalDateTime completedAt = token.getCompletedAt();
        if (started == null || completedAt == null || completedAt.isBefore(started)) return null;
        return Duration.between(started, completedAt).toSeconds() / 60.0;
    }

    private double jainsFairnessIndex(Map<Long, List<Double>> waitsByService) {
        List<Double> averages = waitsByService.values().stream()
                .map(values -> values.stream().mapToDouble(Double::doubleValue).average().orElse(0))
                .toList();
        if (averages.isEmpty()) return 1;
        double sum = averages.stream().mapToDouble(Double::doubleValue).sum();
        double sumSquares = averages.stream().mapToDouble(value -> value * value).sum();
        if (sumSquares == 0) return 1;
        return sum * sum / (averages.size() * sumSquares);
    }

    private double average(List<Double> values) {
        return values.stream().mapToDouble(Double::doubleValue).average().orElse(0);
    }

    private double round(double value, int scale) {
        double factor = Math.pow(10, scale);
        return Math.round(value * factor) / factor;
    }
}
