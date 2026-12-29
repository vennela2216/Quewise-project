package com.queuewise.service.dsa;

import com.queuewise.entity.Counter;
import org.springframework.stereotype.Component;

import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Distributes dispatches evenly across OPEN counters using round-robin rotation
 * while matching wheelchair-accessible counters for PWD/DISABLED visitors.
 */
@Component
public class CounterRingManager {

    private final Map<String, Integer> cursorByKey = new ConcurrentHashMap<>();

    public void rehydrate(List<Counter> counters) {
        cursorByKey.clear();
        Map<String, List<Counter>> countersByService = counters.stream()
                .collect(Collectors.groupingBy(counter -> counter.getBranchId() + ":" + counter.getServiceId()));

        countersByService.forEach((key, serviceCounters) -> {
            List<Counter> open = serviceCounters.stream()
                    .filter(counter -> "OPEN".equalsIgnoreCase(counter.getStatus()))
                    .sorted(Comparator.comparing(Counter::getId))
                    .toList();
            int cursor = 0;
            Counter lastAssigned = open.stream()
                    .filter(counter -> counter.getCurrentTokenId() != null)
                    .max(Comparator.comparing(Counter::getUpdatedAt, Comparator.nullsFirst(Comparator.naturalOrder())))
                    .orElse(null);
            if (lastAssigned != null && !open.isEmpty()) {
                int lastIndex = open.indexOf(lastAssigned);
                cursor = (lastIndex + 1) % open.size();
            }
            cursorByKey.put(key + ":false", cursor);
            cursorByKey.put(key + ":true", cursor);
        });
    }

    public Optional<Counter> selectNextCounter(
            Long branchId,
            Long serviceId,
            List<Counter> counters,
            boolean requiresWheelchair) {

        List<Counter> open = counters.stream()
                .filter(c -> "OPEN".equalsIgnoreCase(c.getStatus()))
                .filter(c -> serviceId.equals(c.getServiceId()))
                .filter(c -> !requiresWheelchair || Boolean.TRUE.equals(c.getIsWheelchairAccessible()))
                .sorted(Comparator
                        .comparing((Counter counter) -> counter.getCurrentTokenId() != null)
                        .thenComparing(Counter::getId))
                .toList();

        if (open.isEmpty()) return Optional.empty();
        String key = branchId + ":" + serviceId + ":" + requiresWheelchair;
        int idx = cursorByKey.getOrDefault(key, 0) % open.size();
        cursorByKey.put(key, (idx + 1) % open.size());
        return Optional.of(open.get(idx));
    }
}
