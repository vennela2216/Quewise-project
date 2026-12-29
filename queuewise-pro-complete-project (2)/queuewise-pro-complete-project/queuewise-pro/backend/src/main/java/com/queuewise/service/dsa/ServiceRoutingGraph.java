package com.queuewise.service.dsa;

import com.queuewise.entity.ServiceEdge;
import com.queuewise.entity.ServiceEntity;
import org.springframework.stereotype.Component;

import java.util.*;

/**
 * Weighted Directed Acyclic Graph (DAG) for multi-step service routing.
 * Provides DFS cycle detection and Dijkstra shortest-time path (walk + live wait).
 */
@Component
public class ServiceRoutingGraph {

    public boolean wouldCreateCycle(List<ServiceEdge> existingEdges, Long fromId, Long toId) {
        if (Objects.equals(fromId, toId)) return true;
        Map<Long, List<Long>> adj = new HashMap<>();
        for (ServiceEdge e : existingEdges) {
            adj.computeIfAbsent(e.getFromServiceId(), k -> new ArrayList<>()).add(e.getToServiceId());
        }
        adj.computeIfAbsent(fromId, k -> new ArrayList<>()).add(toId);
        // DFS from toId looking for fromId
        Set<Long> visited = new HashSet<>();
        Deque<Long> stack = new ArrayDeque<>();
        stack.push(toId);
        while (!stack.isEmpty()) {
            Long curr = stack.pop();
            if (Objects.equals(curr, fromId)) return true;
            if (visited.add(curr)) {
                for (Long next : adj.getOrDefault(curr, List.of())) {
                    stack.push(next);
                }
            }
        }
        return false;
    }

    public Map<String, Object> findOptimalPath(
            Long startServiceId,
            Long endServiceId,
            List<ServiceEdge> edges,
            List<ServiceEntity> services,
            Map<Long, Integer> liveWaitByService) {
        return findOptimalPath(startServiceId, endServiceId, edges, services, liveWaitByService, Map.of());
    }

    public Map<String, Object> findOptimalPath(
            Long startServiceId,
            Long endServiceId,
            List<ServiceEdge> edges,
            List<ServiceEntity> services,
            Map<Long, Integer> liveWaitByService,
            Map<Long, Integer> openCountersByService) {

        Map<Long, List<ServiceEdge>> adj = new HashMap<>();
        for (ServiceEdge e : edges) {
            adj.computeIfAbsent(e.getFromServiceId(), k -> new ArrayList<>()).add(e);
        }
        Map<Long, ServiceEntity> serviceMap = new HashMap<>();
        for (ServiceEntity s : services) {
            serviceMap.put(s.getId(), s);
        }

        Map<Long, Long> dist = new HashMap<>();
        Map<Long, Long> prev = new HashMap<>();
        Map<Long, ServiceEdge> prevEdge = new HashMap<>();
        PriorityQueue<long[]> pq = new PriorityQueue<>(Comparator.comparingLong(a -> a[1]));

        int startWait = liveWaitByService.getOrDefault(startServiceId, 0);
        dist.put(startServiceId, (long) startWait);
        pq.offer(new long[]{startServiceId, startWait});

        while (!pq.isEmpty()) {
            long[] curr = pq.poll();
            long u = curr[0];
            long d = curr[1];
            if (d > dist.getOrDefault(u, Long.MAX_VALUE)) continue;
            if (u == endServiceId) break;

            for (ServiceEdge e : adj.getOrDefault(u, List.of())) {
                long v = e.getToServiceId();
                long walk = e.getTransitionWalkMins() != null ? Math.max(0, e.getTransitionWalkMins()) : 2;
                long wait = Math.max(0, liveWaitByService.getOrDefault(v, 0));
                long alt = d + walk + wait;
                if (alt < dist.getOrDefault(v, Long.MAX_VALUE)) {
                    dist.put(v, alt);
                    prev.put(v, u);
                    prevEdge.put(v, e);
                    pq.offer(new long[]{v, alt});
                }
            }
        }

        List<Long> pathIds = new ArrayList<>();
        if (dist.containsKey(endServiceId)) {
            for (Long at = endServiceId; at != null; at = prev.get(at)) {
                pathIds.add(at);
            }
            Collections.reverse(pathIds);
        }

        List<Map<String, Object>> steps = new ArrayList<>();
        List<String> orderedServiceCodes = new ArrayList<>();
        long totalEstimatedMins = dist.getOrDefault(endServiceId, -1L);
        for (Long id : pathIds) {
            ServiceEntity s = serviceMap.get(id);
            Long previousId = prev.get(id);
            ServiceEdge incomingEdge = previousId == null ? null : prevEdge.get(id);
            int walkMins = incomingEdge == null
                    ? 0
                    : incomingEdge.getTransitionWalkMins() == null
                    ? 2
                    : Math.max(0, incomingEdge.getTransitionWalkMins());
            int waitMins = Math.max(0, liveWaitByService.getOrDefault(id, 0));
            int stepEstimatedMins = waitMins + walkMins;
            Map<String, Object> step = new LinkedHashMap<>();
            step.put("serviceId", id);
            step.put("serviceCode", s != null ? s.getServiceCode() : "SVC-" + id);
            step.put("serviceName", s != null ? s.getServiceName() : "Service #" + id);
            step.put("estimatedWaitMins", waitMins);
            step.put("waitMins", waitMins);
            step.put("liveWaitMins", waitMins);
            step.put("openCounters", openCountersByService.getOrDefault(id, 0));
            step.put("walkMins", walkMins);
            step.put("estimatedMins", stepEstimatedMins);
            steps.add(step);
            orderedServiceCodes.add((String) step.get("serviceCode"));
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("reachable", !pathIds.isEmpty());
        result.put("orderedServiceCodes", orderedServiceCodes);
        result.put("stepBreakdown", steps);
        result.put("totalEstimatedMins", totalEstimatedMins);
        result.put("totalEstimatedMinutes", totalEstimatedMins);
        result.put("path", steps);
        return result;
    }
}
