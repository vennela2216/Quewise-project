package com.queuewise.controller;

import com.queuewise.entity.*;
import com.queuewise.dto.RegisterOrgRequest;
import com.queuewise.repository.*;
import com.queuewise.security.TenantContext;
import com.queuewise.service.RotatingQrService;
import com.queuewise.service.ServiceSequenceService;
import com.queuewise.service.dsa.InterleavedAgingScheduler;
import com.queuewise.service.dsa.ServiceRoutingGraph;
import com.queuewise.common.enums.Role;
import com.queuewise.service.AutoDispatchBufferService;
import com.queuewise.service.NotificationService;
import com.queuewise.service.TokenReadinessCheckService;
import com.queuewise.service.TokenService;
import com.queuewise.service.WaitPredictionService;
import com.queuewise.service.dsa.CounterRingManager;
import com.queuewise.websocket.QueueWebSocketPublisher;

import lombok.RequiredArgsConstructor;

import org.springframework.http.HttpStatus;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;

/**
 * Adds all V2.1 queue, mobility, offline-sync, routing,
 * replay, and AI-insight endpoints.
 *
 * Uses X-Tenant-Id via TenantHeaderInterceptor.
 */

@RestController
@RequestMapping("/api/v2")
@RequiredArgsConstructor
@Transactional
public class QueueV2Controller {

    private final TokenRepository tokenRepository;
    private final TokenEventRepository tokenEventRepository;
    private final ServiceRepository serviceRepository;
    private final ServiceEdgeRepository serviceEdgeRepository;
    private final CounterRepository counterRepository;
    private final WaitPredictionRepository waitPredictionRepository;
    private final BranchRepository branchRepository;
    private final TenantRepository tenantRepository;
    private final FeedbackRepository feedbackRepository;
    private final AnalyticsRepository analyticsRepository;
    private final ServiceRoutingGraph routingGraph;
    private final InterleavedAgingScheduler agingScheduler;
    private final ServiceSequenceService sequenceService;
    private final RotatingQrService rotatingQrService;
    private final UserRepository userRepository;
    private final CustomerRepository customerRepository;
    private final CounterRingManager counterRingManager;
    private final AutoDispatchBufferService autoDispatchBufferService;
    private final NotificationService notificationService;
    private final TokenReadinessCheckService tokenReadinessCheckService;
    private final TokenService tokenService;
    private final WaitPredictionService waitPredictionService;
    private final QueueWebSocketPublisher wsPublisher;
    private final java.security.SecureRandom secureRandom = new java.security.SecureRandom();


    private Long tenantId() {
        return TenantContext.getTenantId();
    }


    private void logEvent(
            Token t,
            String type,
            String from,
            String to,
            String meta) {

        TokenEvent ev = new TokenEvent();

        ev.setTenantId(t.getTenantId());
        ev.setBranchId(t.getBranchId());
        ev.setTokenId(t.getId());
        ev.setCounterId(t.getCounterId());
        ev.setEventType(type);
        ev.setFromStatus(from);
        ev.setToStatus(to);
        ev.setMetadataJson(meta);

        tokenEventRepository.save(ev);
    }


    private Token getToken(Long id) {

        return tokenRepository.findByTenantIdAndId(tenantId(), id)
                .orElseThrow(() ->
                        new ResponseStatusException(
                                HttpStatus.NOT_FOUND,
                                "Token not found: " + id
                        )
                );
    }

    private Counter getCounter(Long id) {
        return counterRepository.findById(id)
                .filter(counter -> tenantId().equals(counter.getTenantId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Counter not found: " + id));
    }

    // --------------------------------------------------
    // 1. Optimal Dijkstra Multi-Step Route
    // --------------------------------------------------

    @GetMapping("/routing/optimal")
    public Map<String, Object> optimalRoute(
            @RequestParam Long branchId,
            @RequestParam Long fromServiceId,
            @RequestParam Long toServiceId) {

        List<ServiceEntity> services =
                serviceRepository.findByTenantIdAndBranchId(
                        tenantId(),
                        branchId
                );

        List<ServiceEdge> edges =
                serviceEdgeRepository.findAll()
                        .stream()
                        .filter(e -> Objects.equals(e.getTenantId(), tenantId())
                                && Objects.equals(e.getBranchId(), branchId))
                        .toList();

        List<Counter> counters = counterRepository.findByTenantIdAndBranchId(tenantId(), branchId);
        Map<Long, Integer> liveWait = calculateLiveWaits(branchId, services, counters);
        Map<Long, Integer> openCounters = calculateOpenCounterCounts(services, counters);

        return routingGraph.findOptimalPath(
                fromServiceId,
                toServiceId,
                edges,
                services,
                liveWait,
                openCounters
        );
    }

    @GetMapping("/routing/graph")
    public Map<String, Object> routingGraph(@RequestParam Long branchId) {
        List<ServiceEntity> services = serviceRepository.findByTenantIdAndBranchId(tenantId(), branchId);
        List<ServiceEdge> edges = serviceEdgeRepository.findByTenantId(tenantId()).stream()
                .filter(edge -> Objects.equals(edge.getBranchId(), branchId))
                .toList();
        List<Counter> counters = counterRepository.findByTenantIdAndBranchId(tenantId(), branchId);
        Map<Long, Integer> liveWaitByService = calculateLiveWaits(branchId, services, counters);
        Map<Long, Integer> openCountersByService = calculateOpenCounterCounts(services, counters);
        Map<Long, ServiceEntity> servicesById = new HashMap<>();
        services.forEach(service -> servicesById.put(service.getId(), service));

        List<Map<String, Object>> nodes = services.stream().map(service -> {
            Map<String, Object> node = new LinkedHashMap<>();
            node.put("serviceId", service.getId());
            node.put("serviceCode", service.getServiceCode());
            node.put("serviceName", service.getServiceName());
            node.put("liveWaitMins", liveWaitByService.getOrDefault(service.getId(), 0));
            node.put("openCounters", openCountersByService.getOrDefault(service.getId(), 0));
            return node;
        }).toList();

        List<Map<String, Object>> transitions = edges.stream().map(edge -> {
            Map<String, Object> transition = new LinkedHashMap<>();
            transition.put("id", edge.getId());
            transition.put("fromServiceId", edge.getFromServiceId());
            transition.put("toServiceId", edge.getToServiceId());
            transition.put("fromServiceCode", serviceCode(servicesById.get(edge.getFromServiceId()), edge.getFromServiceId()));
            transition.put("toServiceCode", serviceCode(servicesById.get(edge.getToServiceId()), edge.getToServiceId()));
            transition.put("transitionWalkMins", edge.getTransitionWalkMins());
            transition.put("isMandatory", edge.getIsMandatory());
            return transition;
        }).toList();

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("nodes", nodes);
        result.put("edges", transitions);
        return result;
    }

    private Map<Long, Integer> calculateLiveWaits(Long branchId, List<ServiceEntity> services) {
        return calculateLiveWaits(
                branchId,
                services,
                counterRepository.findByTenantIdAndBranchId(tenantId(), branchId));
    }

    private Map<Long, Integer> calculateLiveWaits(
            Long branchId,
            List<ServiceEntity> services,
            List<Counter> counters) {
        Map<Long, Integer> liveWaitByService = new HashMap<>();
        LocalDateTime queueDateStart = java.time.LocalDate.now(java.time.ZoneId.systemDefault()).atStartOfDay();
        LocalDateTime queueDateEnd = queueDateStart.plusDays(1);
        List<Token> todayTokens = tokenRepository
                .findByTenantIdAndBranchIdAndIssuedAtGreaterThanEqualAndIssuedAtLessThanOrderByIssuedAtAsc(
                        tenantId(), branchId, queueDateStart, queueDateEnd);
        for (ServiceEntity service : services) {
            List<Token> serviceTokens = todayTokens.stream()
                    .filter(token -> Objects.equals(token.getServiceId(), service.getId()))
                    .filter(token -> List.of("SERVING", "IN_SERVICE", "CALLED", "READY",
                            "RECOVERY_QUEUED", "BOOKED").contains(token.getStatus().toUpperCase(Locale.ROOT)))
                    .toList();
            long waitingCount = serviceTokens.stream()
                    .filter(token -> !"SERVING".equalsIgnoreCase(token.getStatus())
                            && !"IN_SERVICE".equalsIgnoreCase(token.getStatus()))
                    .count();
            boolean serving = serviceTokens.stream()
                    .anyMatch(token -> "SERVING".equalsIgnoreCase(token.getStatus())
                            || "IN_SERVICE".equalsIgnoreCase(token.getStatus()));
            long openCounterCount = counters.stream()
                    .filter(counter -> Objects.equals(counter.getServiceId(), service.getId()))
                    .filter(counter -> "OPEN".equalsIgnoreCase(counter.getStatus()))
                    .count();
            BigDecimal emaMinutes = waitPredictionRepository
                    .findFirstByTenantIdAndBranchIdAndServiceIdOrderByCalculatedAtDescIdDesc(
                            tenantId(), branchId, service.getId())
                    .map(WaitPrediction::getEmaServiceMinutes)
                    .filter(Objects::nonNull)
                    .orElseGet(() -> BigDecimal.valueOf(
                            service.getAvgServiceMins() == null ? 10 : Math.max(1, service.getAvgServiceMins())));
            int waitMinutes = (serving
                    ? Math.max(1, (int) Math.ceil(emaMinutes.doubleValue() / 2.0))
                    : 0) + BigDecimal.valueOf(waitingCount)
                    .multiply(emaMinutes)
                    .divide(BigDecimal.valueOf(Math.max(1, openCounterCount)), 0, RoundingMode.CEILING)
                    .intValue();
            if (waitingCount > 0 || serving) waitMinutes = Math.max(1, waitMinutes);
            liveWaitByService.put(service.getId(), Math.max(0, waitMinutes));
        }
        return liveWaitByService;
    }

    private Map<Long, Integer> calculateOpenCounterCounts(List<ServiceEntity> services, List<Counter> counters) {
        Map<Long, Integer> openCountersByService = new HashMap<>();
        for (ServiceEntity service : services) {
            int openCount = (int) counters.stream()
                    .filter(counter -> Objects.equals(counter.getServiceId(), service.getId()))
                    .filter(counter -> "OPEN".equalsIgnoreCase(counter.getStatus()))
                    .count();
            openCountersByService.put(service.getId(), openCount);
        }
        return openCountersByService;
    }

    private String serviceCode(ServiceEntity service, Long id) {
        return service == null ? "SVC-" + id : service.getServiceCode();
    }


    // --------------------------------------------------
    // 2. Roam-Free Travel Shield
    // --------------------------------------------------

    @PatchMapping("/tokens/{id}/roam-lock")
    public Token setRoamLock(
            @PathVariable Long id,
            @RequestParam int returnTravelMins,
            @RequestParam boolean locked) {

        Token t = getToken(id);
        if (locked && returnTravelMins < 1) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "returnTravelMins must be at least 1");
        }

        t.setIsRoamLocked(locked);

        t.setRoamUntil(
                locked
                        ? LocalDateTime.now().plusMinutes(returnTravelMins)
                        : null
        );

        Token saved = tokenRepository.save(t);

        logEvent(
                saved,
                locked ? "ROAM_LOCKED" : "ROAM_UNLOCKED",
                t.getStatus(),
                t.getStatus(),
                "{\"returnTravelMins\":" + returnTravelMins + "}"
        );
        wsPublisher.publishBranchUpdate(saved.getTenantId(), saved.getBranchId(), "ROAM_LOCK_UPDATED", saved);
        notificationService.notifyApproachingQueue(saved.getTenantId(), saved.getBranchId());

        return saved;
    }


    // --------------------------------------------------
    // 3. Step-Back Snooze
    // --------------------------------------------------

    @PostMapping("/tokens/{id}/snooze")
    public Token snooze(@PathVariable Long id) {

        Token t = getToken(id);

        if (t.getSnoozeCount() >= 2) {

            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Maximum 2 snoozes reached for this token"
            );
        }

        t.setSnoozeCount(t.getSnoozeCount() + 1);

        t.setEffectivePriorityScore(
                Math.max(
                        1,
                        t.getEffectivePriorityScore() - 5
                )
        );

        Token saved = tokenRepository.save(t);

        logEvent(
                saved,
                "SNOOZED",
                t.getStatus(),
                t.getStatus(),
                "{\"snoozeCount\":" + saved.getSnoozeCount() + "}"
        );
        wsPublisher.publishBranchUpdate(saved.getTenantId(), saved.getBranchId(), "TOKEN_SNOOZED", saved);
        notificationService.notifyApproachingQueue(saved.getTenantId(), saved.getBranchId());
        waitPredictionService.recalculateAllActivePredictions(saved.getTenantId(), saved.getBranchId(), saved.getServiceId());

        return saved;
    }


    // --------------------------------------------------
    // 4. Mark Missed / NO_SHOW_GRACE
    // --------------------------------------------------

    @PostMapping("/tokens/{id}/no-show-grace")
    public Token markNoShowGrace(@PathVariable Long id) {

        Token t = getToken(id);

        Tenant tenant =
                tenantRepository.findById(
                        t.getTenantId()
                ).orElse(null);

        boolean vulnerable =
                Set.of(
                        "PREGNANT",
                        "PWD_DISABLED",
                        "DISABLED",
                        "SENIOR_CITIZEN"
                ).contains(
                        String.valueOf(
                                t.getPriorityTier()
                        ).toUpperCase()
                );

        int graceSecs = vulnerable
                ? (tenant != null
                        ? tenant.getPriorityGraceSeconds()
                        : 180)
                : (tenant != null
                        ? tenant.getNoShowGraceSeconds()
                        : 90);

        String prev = t.getStatus();
        Long previousCounterId = t.getCounterId();

        t.setStatus("NO_SHOW_GRACE");

        t.setGraceExpiresAt(
                LocalDateTime.now().plusSeconds(graceSecs)
        );

        t.setCounterId(null);

        Token saved = tokenRepository.save(t);
        if (previousCounterId != null) {
            counterRepository.findById(previousCounterId).ifPresent(counter -> {
                counter.setCurrentTokenId(null);
                counterRepository.save(counter);
            });
        }

        logEvent(
                saved,
                "NO_SHOW_GRACE",
                prev,
                "NO_SHOW_GRACE",
                "{\"graceSeconds\":" + graceSecs + "}"
        );
        notificationService.publishTokenNotification(
                saved,
                "RECOVERY_GRACE",
                "Recovery grace started",
                "Token " + saved.getTokenNumber() + " is in its recovery grace window."
        );
        wsPublisher.publishBranchUpdate(saved.getTenantId(), saved.getBranchId(), "RECOVERY_GRACE", saved);
        notificationService.notifyApproachingQueue(saved.getTenantId(), saved.getBranchId());

        return saved;
    }


    // --------------------------------------------------
    // 5. Recover Missed Token
    // --------------------------------------------------

    @PostMapping("/tokens/{id}/recover-missed")
    public Token recoverMissed(@PathVariable Long id) {

        Token t = getToken(id);

        if (!"NO_SHOW_GRACE".equals(t.getStatus())) {

            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Token is not in NO_SHOW_GRACE state"
            );
        }

        if (t.getRecoveryCount() >= 1) {

            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Missed-turn recovery allowed only once per token"
            );
        }

        t.setStatus("READY");

        t.setRecoveryCount(
                t.getRecoveryCount() + 1
        );

        t.setGraceExpiresAt(null);

        Token saved = tokenRepository.save(t);

        logEvent(
                saved,
                "RECOVERED_MISSED",
                "NO_SHOW_GRACE",
                "READY",
                "{\"recoveryCount\":1}"
        );
        wsPublisher.publishBranchUpdate(saved.getTenantId(), saved.getBranchId(), "TOKEN_RECOVERED", saved);
        notificationService.notifyApproachingQueue(saved.getTenantId(), saved.getBranchId());

        return saved;
    }


    // --------------------------------------------------
    // 6. Staff Transfer
    // --------------------------------------------------

    @PostMapping("/tokens/{id}/transfer")
    public Token transfer(
            @PathVariable Long id,
            @RequestParam Long toServiceId) {

        Token t = getToken(id);

        Long oldService = t.getServiceId();
        Long oldCounterId = t.getCounterId();

        t.setServiceId(toServiceId);
        t.setCounterId(null);
        t.setStatus("READY");

        Token saved = tokenRepository.save(t);
        if (oldCounterId != null) {
            counterRepository.findById(oldCounterId).ifPresent(counter -> {
                counter.setCurrentTokenId(null);
                counterRepository.save(counter);
            });
        }

        logEvent(
                saved,
                "TRANSFERRED",
                t.getStatus(),
                "READY",
                "{\"fromService\":" + oldService
                        + ",\"toService\":" + toServiceId + "}"
        );
        wsPublisher.publishBranchUpdate(saved.getTenantId(), saved.getBranchId(), "TOKEN_TRANSFERRED", saved);
        notificationService.notifyApproachingQueue(saved.getTenantId(), saved.getBranchId());

        return saved;
    }


    // --------------------------------------------------
    // Escalate Priority
    // --------------------------------------------------

    @PostMapping("/tokens/{id}/escalate")
    public Token escalate(
            @PathVariable Long id,
            @RequestParam(required = false) String reason) {

        Token t = getToken(id);

        t.setPriorityTier("EMERGENCY");
        t.setPriorityVerified(true);
        t.setEffectivePriorityScore(100);

        Token saved = tokenRepository.save(t);

        logEvent(
                saved,
                "SOS_ESCALATED",
                t.getStatus(),
                t.getStatus(),
                reason == null || reason.isBlank()
                        ? "{\"tier\":\"EMERGENCY\"}"
                        : "{\"tier\":\"EMERGENCY\",\"reason\":\"" + escapeJson(reason.trim()) + "\"}"
        );
        wsPublisher.publishBranchUpdate(saved.getTenantId(), saved.getBranchId(), "TOKEN_ESCALATED", saved);
        notificationService.notifyApproachingQueue(saved.getTenantId(), saved.getBranchId());

        return saved;
    }


    // --------------------------------------------------
    // Verify Priority
    // --------------------------------------------------

    @PostMapping("/tokens/{id}/verify-priority")
    public Token verifyPriority(
            @PathVariable Long id,
            @RequestParam boolean verified,
            @RequestParam(required = false) String tier) {

        Token t = getToken(id);

        Tenant tenant =
                tenantRepository.findById(
                        t.getTenantId()
                ).orElse(null);

        boolean vipEnabled =
                tenant != null
                        && Boolean.TRUE.equals(
                                tenant.getVipEnabled()
                        );

        String finalTier = verified
                ? (tier != null
                        ? tier.toUpperCase()
                        : t.getPriorityTier())
                : "REGULAR";

        t.setPriorityTier(finalTier);

        t.setPriorityVerified(verified);

        t.setEffectivePriorityScore(
                InterleavedAgingScheduler.basePriorityFor(
                        finalTier,
                        vipEnabled
                )
        );

        Token saved = tokenRepository.save(t);

        logEvent(
                saved,
                "PRIORITY_VERIFIED",
                t.getStatus(),
                t.getStatus(),
                "{\"verified\":" + verified + "}"
        );
        wsPublisher.publishBranchUpdate(saved.getTenantId(), saved.getBranchId(), "PRIORITY_UPDATED", saved);
        notificationService.notifyApproachingQueue(saved.getTenantId(), saved.getBranchId());

        return saved;
    }


    // --------------------------------------------------
    // Undo Complete
    // --------------------------------------------------

    @PostMapping("/tokens/{id}/undo-complete")
    public Token undoComplete(@PathVariable Long id) {

        Token t = getToken(id);

        if (!"COMPLETED".equals(t.getStatus())) {

            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Only COMPLETED tokens can be undone"
            );
        }

        if (
                t.getCompletedAt() != null
                        && Duration.between(
                                t.getCompletedAt(),
                                LocalDateTime.now()
                        ).getSeconds() > 30
        ) {

            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "30-second undo window has expired"
            );
        }

        t.setStatus("IN_SERVICE");

        t.setCompletedAt(null);

        Token saved = tokenRepository.save(t);
        if (t.getCounterId() != null) {
            autoDispatchBufferService.cancelAutoDispatch(t.getTenantId(), t.getBranchId(), t.getCounterId());
            counterRepository.findById(t.getCounterId()).ifPresent(counter -> {
                counter.setCurrentTokenId(t.getId());
                if ("PAUSED".equalsIgnoreCase(counter.getStatus())) counter.setStatus("OPEN");
                counterRepository.save(counter);
            });
        }

        logEvent(
                saved,
                "UNDO_COMPLETE",
                "COMPLETED",
                "IN_SERVICE",
                "{}"
        );
        wsPublisher.publishBranchUpdate(saved.getTenantId(), saved.getBranchId(), "UNDO_COMPLETE", saved);
        waitPredictionService.recalculateAllActivePredictions(
                saved.getTenantId(),
                saved.getBranchId(),
                saved.getServiceId()
        );

        return saved;
    }


    // --------------------------------------------------
    // 7. Offline Reception Sync
    // --------------------------------------------------

    @PostMapping("/tokens/sync-offline")
    public List<Token> syncOffline(
            @RequestBody List<Map<String, String>> batch) {

        List<Token> synced = new ArrayList<>();
        Map<String, Long[]> impactedQueues = new LinkedHashMap<>();

        List<Map<String, String>> chronologicalBatch = new ArrayList<>(batch);
        chronologicalBatch.sort(Comparator.comparing(this::offlineIssuedAt));

        for (Map<String, String> item : chronologicalBatch) {

            String syncId = item.get("clientSyncId");

            Long tId = Long.valueOf(
                    item.getOrDefault(
                            "tenantId",
                            String.valueOf(tenantId())
                    )
            );

            if (syncId != null && !syncId.isBlank()) {

                Optional<Token> existing =
                        tokenRepository.findByTenantIdAndClientSyncId(
                                tId,
                                syncId
                        );

                if (existing.isPresent()) {

                    synced.add(existing.get());

                    continue;
                }
            }

            Long branchId = Long.valueOf(
                    item.getOrDefault("branchId", "1")
            );

            Long serviceId = Long.valueOf(
                    item.getOrDefault("serviceId", "1")
            );

            Long customerId = Long.valueOf(
                    item.getOrDefault("customerId", "1")
            );

            String serviceCode =
                    item.getOrDefault("serviceCode", "OFF");
            LocalDateTime issuedAt = LocalDateTime.ofInstant(
                    offlineIssuedAt(item), java.time.ZoneId.systemDefault());

            Token tok = new Token();

            tok.setTenantId(tId);
            tok.setBranchId(branchId);
            tok.setServiceId(serviceId);
            tok.setCustomerId(customerId);

            tok.setTokenNumber(
                    sequenceService.generateTokenNumber(
                            tId,
                            branchId,
                            serviceId,
                            serviceCode,
                            issuedAt.toLocalDate(),
                            "OFFLINE_SYNC"
                    )
            );

            String recoveryPin = item.get("recoveryPin");
            tok.setRecoveryPin(recoveryPin != null && recoveryPin.matches("[0-9]{4}")
                    ? recoveryPin
                    : String.format("%04d", secureRandom.nextInt(10000)));

            tok.setSource("OFFLINE_SYNC");

            tok.setClientSyncId(syncId);

            tok.setStatus("READY");
            tok.setDocsVerified(true);

            tok.setPriorityTier(
                    item.getOrDefault(
                            "priorityTier",
                            "REGULAR"
                    )
            );

            tok.setPriorityVerified(false);
            tok.setEffectivePriorityScore(10);
            tok.setIsRoamLocked(false);
            tok.setSnoozeCount(0);
            tok.setRecoveryCount(0);

            tok.setIssuedAt(issuedAt);
            tok.setArrivedAt(issuedAt);

            Token saved = tokenRepository.save(tok);
            agingScheduler.registerToken(saved);
            logEvent(saved, "OFFLINE_SYNCED", null, "READY", "{\"clientSyncId\":\"" + syncId + "\"}");
            wsPublisher.publishBranchUpdate(tId, branchId, "OFFLINE_SYNCED", saved);
            synced.add(saved);
            impactedQueues.put(
                    tId + ":" + branchId + ":" + serviceId,
                    new Long[]{tId, branchId, serviceId}
            );
        }

        impactedQueues.values().forEach(queue ->
                waitPredictionService.recalculateAllActivePredictions(queue[0], queue[1], queue[2]));
        synced.stream()
                .map(Token::getBranchId)
                .distinct()
                .forEach(branch -> notificationService.notifyApproachingQueue(tenantId(), branch));
        return synced;
    }

    private java.time.Instant offlineIssuedAt(Map<String, String> item) {
        String timestamp = item.get("offlineIssuedAt");
        if (timestamp == null || timestamp.isBlank()) return java.time.Instant.now();
        try {
            return java.time.Instant.parse(timestamp);
        } catch (java.time.format.DateTimeParseException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid offlineIssuedAt timestamp", ex);
        }
    }


    // --------------------------------------------------
    // 8. Lobby QR + GPS Geofence Validation
    // --------------------------------------------------

    @PostMapping("/tokens/{id}/verify-arrival")
    public Token verifyArrival(
            @PathVariable Long id,
            @RequestParam(required = false) String qrToken,
            @RequestParam(required = false) Double latitude,
            @RequestParam(required = false) Double longitude) {

        Token t = getToken(id);
        tokenService.validateArrivalDate(t);

        Branch b =
                branchRepository.findById(
                        t.getBranchId()
                ).orElseThrow(() ->
                        new ResponseStatusException(
                                HttpStatus.NOT_FOUND,
                                "Branch not found"
                        )
                );

        if (!"BOOKED".equalsIgnoreCase(t.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Only BOOKED tokens can verify arrival");
        }

        int radius = b.getGeofenceRadiusMeters() == null
                ? 150
                : Math.min(150, b.getGeofenceRadiusMeters());
        boolean ok = false;

        if (qrToken != null && !qrToken.isBlank()) {

            ok = rotatingQrService.isQrValid(
                    b,
                    qrToken
            );
        }

        if (
                !ok
                        && latitude != null
                        && longitude != null
                        && b.getLatitude() != null
                        && b.getLongitude() != null
        ) {

            double dist =
                    rotatingQrService.haversineMeters(
                            latitude,
                            longitude,
                            b.getLatitude().doubleValue(),
                            b.getLongitude().doubleValue()
                    );

            ok = dist <= radius;
        }

        if (!ok) {
            String message = b.getLatitude() == null || b.getLongitude() == null
                    ? "A valid lobby QR is required; GPS check-in is not configured for this branch"
                    : "Arrival verification failed: invalid/expired QR code or outside " + radius + "m geofence";
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    message
            );
        }

        String prev = t.getStatus();

        if (tokenReadinessCheckService.hasMissingRequiredDocs(t)) {
            t.setStatus("HOLD_DOCS");
        } else {
            t.setStatus("READY");
        }
        t.setIsRoamLocked(false);

        t.setArrivedAt(LocalDateTime.now());

        Token saved = tokenRepository.save(t);

        logEvent(
                saved,
                "VERIFIED_ARRIVAL",
                prev,
                saved.getStatus(),
                "{}"
        );
        notificationService.publishTokenNotification(
                saved,
                "ARRIVAL_VERIFIED",
                "Arrival verified",
                "Arrival verified for token " + saved.getTokenNumber() + ". Current status: " + saved.getStatus() + "."
        );
        notificationService.publishTokenEmail(
                saved,
                "ARRIVAL_VERIFIED",
                "Arrival verified",
                "Arrival has been verified for token " + saved.getTokenNumber() + "."
        );
        wsPublisher.publishBranchUpdate(saved.getTenantId(), saved.getBranchId(), "ARRIVAL_VERIFIED", saved);
        notificationService.notifyApproachingQueue(saved.getTenantId(), saved.getBranchId());

        return saved;
    }

    private String escapeJson(String value) {
        return value.replace("\\", "\\\\")
                .replace("\"", "\\\"")
                .replace("\n", "\\n")
                .replace("\r", "\\r");
    }


    // --------------------------------------------------
    // 9. Queue Replay Timeline
    // --------------------------------------------------

    @GetMapping("/analytics/replay")
    public List<TokenEvent> replay(
            @RequestParam Long branchId) {

        return tokenEventRepository.findAll()
                .stream()
                .filter(e ->
                        Objects.equals(
                                e.getBranchId(),
                                branchId
                        )
                )
                .sorted(
                        Comparator.comparing(
                                TokenEvent::getId
                        )
                )
                .toList();
    }


    // --------------------------------------------------
    // AI Insights
    // --------------------------------------------------

    @GetMapping("/analytics/ai-insights")
    public Map<String, Object> aiInsights(
            @RequestParam(defaultValue = "1") Long branchId) {

        List<Token> tokens =
                tokenRepository.findByTenantIdAndBranchIdOrderByIssuedAtAsc(
                        tenantId(),
                        branchId
                );

        List<Counter> counters =
                counterRepository.findByTenantIdAndBranchId(
                        tenantId(),
                        branchId
                );

        long total = tokens.size();

        long holdDocs =
                tokens.stream()
                        .filter(t ->
                                "HOLD_DOCS".equals(
                                        t.getStatus()
                                )
                        )
                        .count();

        long waiting =
                tokens.stream()
                        .filter(t ->
                                "READY".equals(
                                        t.getStatus()
                                )
                        )
                        .count();

        long openCounters =
                counters.stream()
                        .filter(c ->
                                "OPEN".equals(
                                        c.getStatus()
                                )
                        )
                        .count();

        List<String> insights = new ArrayList<>();

        if (
                total > 0
                        && (holdDocs * 100.0 / total) >= 20.0
        ) {

            insights.add(
                    "High HOLD_DOCS rate detected ("
                            + holdDocs
                            + "/"
                            + total
                            + "). Remind visitors of mandatory documents on the booking screen."
            );
        }

        if (waiting > Math.max(1, openCounters) * 4) {

            insights.add(
                    "Congestion alert: "
                            + waiting
                            + " READY tokens waiting across "
                            + openCounters
                            + " open counter(s). Consider opening "
                            + (openCounters + 1)
                            + " counter(s)."
            );
        }

        if (insights.isEmpty()) {

            insights.add(
                    "Queue flow is balanced across open counters. Predicted wait variance is within normal range."
            );
        }

        double avgRating =
                feedbackRepository.findAll()
                        .stream()
                        .mapToInt(f ->
                                f.getRating() != null
                                        ? f.getRating()
                                        : 0
                        )
                        .average()
                        .orElse(0.0);

        Map<String, Object> resp = new LinkedHashMap<>();

        resp.put("branchId", branchId);
        resp.put("totalTokens", total);
        resp.put("waitingReady", waiting);
        resp.put("holdDocsCount", holdDocs);
        resp.put("openCounters", openCounters);

        resp.put(
                "recommendedCounters",
                Math.max(
                        1,
                        (int) Math.ceil(waiting / 4.0)
                )
        );

        resp.put(
                "averageCsatRating",
                Math.round(avgRating * 10.0) / 10.0
        );

        resp.put("insights", insights);

        return resp;
    }


    // --------------------------------------------------
    // Update Tenant Policies
    // --------------------------------------------------

    @PatchMapping("/tenant/policies")
    public Tenant updateTenantPolicies(
            @RequestParam(required = false) Boolean vipEnabled,
            @RequestParam(required = false) Integer maxActiveTokens,
            @RequestParam(required = false) Integer noShowGraceSeconds,
            @RequestParam(required = false) Integer priorityGraceSeconds,
            @RequestParam(required = false) Integer autoDispatchSeconds,
            @RequestParam(required = false) Integer agingFactor) {

        Tenant t =
                tenantRepository.findById(
                        tenantId()
                ).orElseThrow(() ->
                        new ResponseStatusException(
                                HttpStatus.NOT_FOUND,
                                "Tenant not found"
                        )
                );

        if (vipEnabled != null) {
            t.setVipEnabled(vipEnabled);
        }

        if (maxActiveTokens != null) {
            t.setMaxActiveTokens(maxActiveTokens);
        }

        if (noShowGraceSeconds != null) {
            t.setNoShowGraceSeconds(noShowGraceSeconds);
        }

        if (priorityGraceSeconds != null) {
            t.setPriorityGraceSeconds(priorityGraceSeconds);
        }

        if (autoDispatchSeconds != null) {
            t.setAutoDispatchSeconds(autoDispatchSeconds);
        }
        if (agingFactor != null) {
            if (agingFactor < 1 || agingFactor > 10) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "agingFactor must be between 1 and 10");
            }
            t.setAgingFactor(agingFactor);
        }

        return tenantRepository.save(t);
    }


    // --------------------------------------------------
    // 10. Atomic Register Organization
    // --------------------------------------------------

    @PostMapping("/auth/register-org")
    @Transactional
    public Map<String, Object> registerOrg(
            @Valid @RequestBody RegisterOrgRequest req) {

        String orgCode = req.orgCode().trim().toUpperCase(Locale.ROOT);
        String orgName = req.orgName().trim();
        String branchName = req.branchName().trim();
        String address = req.address().trim();
        String fullName = req.fullName().trim();
        String email = req.email().trim().toLowerCase(Locale.ROOT);
        String password = req.password();
        String pin = req.staffPin();

        if (
                tenantRepository.findByOrgCode(
                        orgCode
                ).isPresent()
        ) {

            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Organization code already exists"
            );
        }

        if (
                userRepository.findByEmail(
                        email
                ).isPresent()
        ) {

            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Email already registered"
            );
        }

        Tenant tenant = new Tenant();

        tenant.setOrgCode(orgCode);
        tenant.setName(orgName);
        tenant.setIndustryType(req.industryType() == null || req.industryType().isBlank()
                ? "GENERAL" : req.industryType().trim().toUpperCase(Locale.ROOT));
        tenant.setUiLabelsJson(req.uiLabelsJson() == null || req.uiLabelsJson().isBlank()
                ? "{}" : req.uiLabelsJson().trim());
        tenant.setVipEnabled(false);
        tenant.setMaxActiveTokens(1);
        tenant.setNoShowGraceSeconds(90);
        tenant.setPriorityGraceSeconds(180);
        tenant.setAutoDispatchSeconds(15);
        tenant.setAgingFactor(1);

        tenant = tenantRepository.save(tenant);

        Branch branch = new Branch();

        branch.setTenant(tenant);
        branch.setCode(orgCode + "-MAIN");
        branch.setName(branchName);
        branch.setAddress(address);

        branch.setLatitude(
                new java.math.BigDecimal("12.971599")
        );

        branch.setLongitude(
                new java.math.BigDecimal("77.594566")
        );

        branch.setGeofenceRadiusMeters(150);

        branch.setOpenTime(
                java.time.LocalTime.of(8, 0)
        );

        branch.setCloseTime(
                java.time.LocalTime.of(22, 0)
        );

        branch.setCutoffMinutes(30);

        branch.setQrSecret(
                UUID.randomUUID()
                        .toString()
                        .replace("-", "")
                        + UUID.randomUUID()
                        .toString()
                        .replace("-", "")
        );

        branch.setIsActive(true);
        branch.setTenantId(tenant.getId());

        branch = branchRepository.save(branch);

        User admin = new User();

        admin.setTenant(tenant);
        admin.setBranch(branch);
        admin.setTenantId(tenant.getId());
        admin.setBranchId(branch.getId());
        admin.setOrgCode(tenant.getOrgCode());
        admin.setFullName(fullName);
        admin.setEmail(email);
        admin.setPasswordHash(password);
        admin.setStaffPin(pin);
        admin.setRole(Role.ORG_ADMIN);
        admin.setIsActive(true);

        admin = userRepository.save(admin);

        return Map.of(
                "tenant", tenant,
                "userId", admin.getId(),
                "tenantId", tenant.getId(),
                "orgName", tenant.getName(),
                "branchId", branch.getId(),
                "orgCode", tenant.getOrgCode(),
                "role", admin.getRole().name(),
                "fullName", admin.getFullName(),
                "email", admin.getEmail(),
                "user", admin
        );
    }


    // --------------------------------------------------
    // 11. Open Shift
    // --------------------------------------------------

    @PostMapping({
            "/staff/tokens/{id}/defer-not-arrived",
            "/staff/tokens/{id}/defer"
    })
    public Token deferNotArrived(@PathVariable Long id) {
        return tokenService.deferNotArrived(tenantId(), id);
    }

    @PostMapping("/counters/{id}/open-shift")
    @Transactional
    public Map<String, Object> openShift(
            @PathVariable Long id,
            @RequestParam(required = false) Long branchId,
            @RequestParam(required = false) Long serviceId) {

        Counter counter = counterRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Counter not found: " + id));
        tokenService.clearStaleCounterOccupancy(counter);
        Long effectiveTenantId = counter.getTenantId() != null ? counter.getTenantId() : tenantId();
        Long effectiveBranchId = counter.getBranchId() != null
                ? counter.getBranchId()
                : branchId != null ? branchId : 1L;
        Long effectiveServiceId = serviceId != null ? serviceId : counter.getServiceId();
        if (effectiveServiceId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A service is required for this counter");
        }
        ServiceEntity service = serviceRepository.findById(effectiveServiceId)
                .filter(item -> !Boolean.FALSE.equals(item.getIsActive()))
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Active service not found for this tenant"
                ));
        if (service.getTenantId() != null) {
            effectiveTenantId = service.getTenantId();
        }
        if (service.getBranchId() != null && !Objects.equals(service.getBranchId(), effectiveBranchId)) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Service does not belong to the selected branch"
            );
        }
        if (counter.getCurrentTokenId() != null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Counter already has an active token");
        }

        List<Token> ready = List.of();
        ResponseStatusException noRequestedServiceTokens = null;
        try {
            ready = tokenService.findCallableTokens(
                    effectiveTenantId, effectiveBranchId, effectiveServiceId);
        } catch (ResponseStatusException exception) {
            if (exception.getStatusCode().value() != HttpStatus.CONFLICT.value()) throw exception;
            noRequestedServiceTokens = exception;
        }
        if (ready.isEmpty()
                && counter.getServiceId() != null
                && !Objects.equals(counter.getServiceId(), effectiveServiceId)) {
            ServiceEntity counterService = serviceRepository.findById(counter.getServiceId())
                    .filter(item -> !Boolean.FALSE.equals(item.getIsActive()))
                    .filter(item -> item.getBranchId() == null
                            || Objects.equals(item.getBranchId(), effectiveBranchId))
                    .orElse(null);
            if (counterService != null) {
                Long counterServiceTenantId = counterService.getTenantId() == null
                        ? effectiveTenantId : counterService.getTenantId();
                List<Token> counterServiceCandidates;
                try {
                    counterServiceCandidates = tokenService.findCallableTokens(
                            counterServiceTenantId, effectiveBranchId, counterService.getId());
                } catch (ResponseStatusException exception) {
                    if (exception.getStatusCode().value() != HttpStatus.CONFLICT.value()) throw exception;
                    if (noRequestedServiceTokens == null) noRequestedServiceTokens = exception;
                    counterServiceCandidates = List.of();
                }
                if (!counterServiceCandidates.isEmpty()) {
                    service = counterService;
                    effectiveServiceId = counterService.getId();
                    effectiveTenantId = counterServiceTenantId;
                    ready = counterServiceCandidates;
                }
            }
        }

        Optional<Token> next = ready.isEmpty() ? Optional.empty() : Optional.of(ready.get(0));
        if (next.isEmpty()) {
            if (noRequestedServiceTokens != null) throw noRequestedServiceTokens;
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    tokenService.noDispatchCandidatesMessage(
                            effectiveTenantId,
                            effectiveBranchId,
                            effectiveServiceId,
                            service.getServiceCode())
            );
        }

        counter.setStatus("OPEN");
        counterRepository.save(counter);

        Token called = null;

        if (next.isPresent()) {

            called = next.get();

            String prev = called.getStatus();

            called.setTenantId(effectiveTenantId);
            called.setBranchId(effectiveBranchId);
            called.setServiceId(effectiveServiceId);
            called.setStatus("CALLED");
            called.setCounterId(counter.getId());
            called.setCalledAt(LocalDateTime.now());

            called = tokenRepository.save(called);

            counter.setCurrentTokenId(
                    called.getId()
            );

            counterRepository.save(counter);

            logEvent(
                    called,
                    "OPEN_SHIFT_CALL",
                    prev,
                    "CALLED",
                    "{\"counterId\":" + counter.getId() + "}"
            );

            wsPublisher.publishBranchUpdate(
                    effectiveTenantId,
                    effectiveBranchId,
                    "TOKEN_CALLED",
                    called
            );
            String counterName = counter.getCounterLabel() == null ? "Counter " + counter.getId() : counter.getCounterLabel();
            notificationService.publishTokenNotification(
                    called,
                    "TURN_CALLED",
                    "It's your turn",
                    "Token " + called.getTokenNumber() + " — please proceed to " + counterName + " now."
            );
            notificationService.publishTokenEmail(
                    called,
                    "TURN_CALLED",
                    "It's your turn",
                    "Your turn has been called. Please proceed to " + counterName + "."
            );
        }

        notificationService.notifyApproachingQueue(effectiveTenantId, effectiveBranchId);
        return Map.of(
                "counter", counter,
                "calledToken",
                called != null ? called : Map.of()
        );
    }


    // --------------------------------------------------
    // Hold Next Token
    // --------------------------------------------------

    @PostMapping("/staff/tokens/{id}/start")
    public Token startService(@PathVariable Long id) {
        Token token = tokenRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Token not found: " + id));
        return tokenService.startService(token.getTenantId(), id);
    }

    @PostMapping("/counters/{id}/hold-next")
    public Map<String, Object> holdNext(
            @PathVariable Long id,
            @RequestParam Long branchId,
            @RequestParam(defaultValue = "60") int seconds) {

        Counter counter = getCounter(id);
        if (!Objects.equals(counter.getBranchId(), branchId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Counter does not belong to the selected branch");
        }
        autoDispatchBufferService.holdNext(
                tenantId(),
                branchId,
                id,
                seconds
        );

        return autoDispatchBufferService.bufferState(
                tenantId(),
                branchId,
                id
        );
    }

    @PatchMapping("/counters/{id}/break")
    public Counter changeCounterBreak(
            @PathVariable Long id,
            @RequestParam String status) {
        String requested = status.trim().toUpperCase(Locale.ROOT);
        if (!Set.of("OPEN", "DRAINING", "PAUSED").contains(requested)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Counter status must be OPEN, DRAINING, or PAUSED");
        }
        Counter counter = getCounter(id);
        String current = counter.getStatus();
        boolean validTransition = ("OPEN".equals(current) && "DRAINING".equals(requested))
                || ("DRAINING".equals(current) && "PAUSED".equals(requested)
                && counter.getCurrentTokenId() == null)
                || ("PAUSED".equals(current) && "OPEN".equals(requested));
        if (!validTransition) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Invalid counter break transition from " + current + " to " + requested);
        }
        counter.setStatus(requested);
        Counter updated = counterRepository.save(counter);
        wsPublisher.publishBranchUpdate(updated.getTenantId(), updated.getBranchId(), "COUNTER_STATUS_CHANGED", updated);
        notificationService.notifyApproachingQueue(updated.getTenantId(), updated.getBranchId());
        return updated;
    }


    // --------------------------------------------------
    // Buffer Status
    // --------------------------------------------------

    @GetMapping("/counters/{id}/buffer-status")
    public Map<String, Object> bufferStatus(
            @PathVariable Long id,
            @RequestParam Long branchId) {

        Counter counter = getCounter(id);
        if (!Objects.equals(counter.getBranchId(), branchId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Counter does not belong to the selected branch");
        }
        return autoDispatchBufferService.bufferState(
                tenantId(),
                branchId,
                id
        );
    }


    // --------------------------------------------------
    // Complete Token With Auto Dispatch
    // --------------------------------------------------

    @PostMapping("/tokens/{id}/complete-auto-dispatch")
    @Transactional
    public Map<String, Object> completeWithAutoDispatch(
            @PathVariable Long id,
            @RequestParam(required = false) Long tenantId) {

        Token t = tokenRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Token not found: " + id));
        Long effectiveTenantId = t.getTenantId() != null
                ? t.getTenantId()
                : tenantId != null ? tenantId : tenantId();
        if (!"IN_SERVICE".equalsIgnoreCase(t.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Only IN_SERVICE tokens can be completed");
        }

        String prev = t.getStatus();
        Long counterId = t.getCounterId();

        t.setStatus("COMPLETED");
        t.setCompletedAt(LocalDateTime.now());

        Token saved = tokenRepository.save(t);
        Counter assignedCounter = counterId == null
                ? null
                : counterRepository.findById(counterId).orElse(null);
        if (assignedCounter != null) {
            assignedCounter.setCurrentTokenId(null);
            if ("DRAINING".equalsIgnoreCase(assignedCounter.getStatus())) {
                assignedCounter.setStatus("PAUSED");
            }
            counterRepository.save(assignedCounter);
        }

        logEvent(
                saved,
                "SERVICE_COMPLETED",
                prev,
                "COMPLETED",
                "{}"
        );
        notificationService.publishTokenEmail(
                saved,
                "SERVICE_COMPLETED",
                "Service completed",
                "Service for token " + saved.getTokenNumber() + " has been completed."
        );

        wsPublisher.publishBranchUpdate(
                effectiveTenantId,
                t.getBranchId(),
                "TOKEN_COMPLETED",
                saved
        );
        notificationService.notifyApproachingQueue(effectiveTenantId, t.getBranchId());
        waitPredictionService.recalculateAllActivePredictions(effectiveTenantId, t.getBranchId(), t.getServiceId());

        Tenant tenant = tenantRepository.findById(effectiveTenantId).orElse(null);

        int delay =
                tenant != null
                        && tenant.getAutoDispatchSeconds() != null
                        ? tenant.getAutoDispatchSeconds()
                        : 15;

        Long branchId = t.getBranchId();
        Long serviceId = t.getServiceId();
        Long tId = effectiveTenantId;

        if (counterId != null && assignedCounter != null && "OPEN".equalsIgnoreCase(assignedCounter.getStatus())) {

            autoDispatchBufferService.scheduleAutoDispatch(
                    tId,
                    branchId,
                    counterId,
                    delay,
                    () -> {

                        List<Token> ready =
                                tokenRepository.findByTenantIdAndBranchIdAndServiceIdAndStatusOrderByIssuedAtAsc(
                                        tId,
                                        branchId,
                                        serviceId,
                                        "READY"
                                );

                        Counter counter = counterRepository.findById(counterId).orElse(null);
                        if (counter == null || !"OPEN".equalsIgnoreCase(counter.getStatus())) return;

                        boolean vip =
                                tenant != null
                                        && Boolean.TRUE.equals(
                                                tenant.getVipEnabled()
                                        );

                        agingScheduler.pickNextToken(
                                branchId,
                                serviceId,
                                ready,
                                tenant != null && tenant.getAgingFactor() != null ? tenant.getAgingFactor() : 1,
                                vip
                        ).ifPresent(next -> {

                            next.setStatus("CALLED");
                            next.setCounterId(counterId);
                            next.setCalledAt(LocalDateTime.now());

                            Token called =
                                    tokenRepository.save(next);

                            counter.setCurrentTokenId(called.getId());
                            counterRepository.save(counter);

                            logEvent(
                                    called,
                                    "AUTO_DISPATCHED",
                                    "READY",
                                    "CALLED",
                                    "{\"counterId\":" + counterId + "}"
                            );

                            wsPublisher.publishBranchUpdate(
                                    tId,
                                    branchId,
                                    "AUTO_DISPATCHED",
                                    called
                            );
                            waitPredictionService.recalculateAllActivePredictions(tId, branchId, serviceId);
                            String counterName = counter.getCounterLabel() == null ? "Counter " + counter.getId() : counter.getCounterLabel();
                            notificationService.publishTokenNotification(
                                    called,
                                    "TURN_CALLED",
                                    "It's your turn",
                                    "Token " + called.getTokenNumber() + " — please proceed to " + counterName + " now."
                            );
                            notificationService.publishTokenEmail(
                                    called,
                                    "TURN_CALLED",
                                    "It's your turn",
                                    "Your turn has been called. Please proceed to " + counterName + "."
                            );
                            notificationService.notifyApproachingQueue(tId, branchId);
                        });
                    }
            );
        }

        return Map.of(
                "completedToken",
                saved,
                "buffer",
                counterId != null
                        ? autoDispatchBufferService.bufferState(
                                tId,
                                branchId,
                                counterId
                        )
                        : Map.of()
        );
    }


    // --------------------------------------------------
    // 12. Web Push VAPID Subscription
    // --------------------------------------------------

    @PostMapping("/notifications/push-subscribe")
    public Map<String, Object> pushSubscribe(
            @RequestBody Map<String, String> req) {

        Long customerId =
                Long.valueOf(
                        req.getOrDefault(
                                "customerId",
                                "1"
                        )
                );

        Customer c =
                customerRepository.findById(
                        customerId
                ).orElseThrow(() ->
                        new ResponseStatusException(
                                HttpStatus.NOT_FOUND,
                                "Customer not found"
                        )
                );

        c.setPushEndpoint(req.get("endpoint"));
        c.setPushP256dh(req.get("p256dh"));
        c.setPushAuth(req.get("auth"));

        customerRepository.save(c);

        return Map.of(
                "subscribed", true,
                "customerId", customerId
        );
    }

}

@RestController
@RequiredArgsConstructor
@Transactional
class AdminTodayQueueResetController {

    private static final Set<String> ACTIVE_STATUSES = Set.of(
            "BOOKED", "READY", "HOLD_DOCS", "CALLED", "SERVING", "IN_SERVICE",
            "NO_SHOW_GRACE", "RECOVERY_QUEUED"
    );

    private final CounterRepository counterRepository;
    private final TokenRepository tokenRepository;
    private final TokenService tokenService;
    private final InterleavedAgingScheduler agingScheduler;
    private final CounterRingManager counterRingManager;
    private final AutoDispatchBufferService autoDispatchBufferService;
    private final QueueWebSocketPublisher wsPublisher;

    @PostMapping("/api/admin/queue/reset-today")
    public Map<String, Object> resetToday(
            @RequestParam(required = false) Long branchId,
            @RequestParam(required = false) Long serviceId) {
        Long tenantId = TenantContext.getTenantId();
        Long selectedBranchId = branchId == null ? 1L : branchId;
        LocalDate today = LocalDate.now();
        List<Token> todayTokens = tokenRepository
                .findByTenantIdAndBranchIdAndIssuedAtGreaterThanEqualAndIssuedAtLessThanOrderByIssuedAtAsc(
                        tenantId,
                        selectedBranchId,
                        today.atStartOfDay(),
                        today.plusDays(1).atStartOfDay()
                );
        Set<Long> targetTokenIds = todayTokens.stream()
                .filter(token -> serviceId == null || Objects.equals(serviceId, token.getServiceId()))
                .map(Token::getId)
                .collect(java.util.stream.Collectors.toSet());
        List<Counter> counters = counterRepository.findByTenantIdAndBranchId(tenantId, selectedBranchId).stream()
                .filter(counter -> serviceId == null
                        || Objects.equals(counter.getServiceId(), serviceId)
                        || targetTokenIds.contains(counter.getCurrentTokenId()))
                .toList();
        for (Counter counter : counters) {
            autoDispatchBufferService.cancelAutoDispatch(tenantId, selectedBranchId, counter.getId());
        }

        Map<String, Integer> resetCounts = tokenService.resetTodayQueue(tenantId, selectedBranchId, serviceId);
        List<Token> remainingActiveTokens = tokenRepository.findAll().stream()
                .filter(token -> token.getIssuedAt() != null && token.getIssuedAt().toLocalDate().equals(today))
                .filter(token -> token.getStatus() != null
                        && ACTIVE_STATUSES.contains(token.getStatus().toUpperCase(Locale.ROOT)))
                .toList();
        agingScheduler.rehydrate(remainingActiveTokens);
        counterRingManager.rehydrate(counterRepository.findByStatusIn(List.of("OPEN")));
        wsPublisher.publishBranchUpdate(
                tenantId,
                selectedBranchId,
                "QUEUE_RESET",
                Map.of(
                        "branchId", selectedBranchId,
                        "serviceId", serviceId == null ? 0L : serviceId,
                        "resetCounts", resetCounts
                )
        );
        return Map.of(
                "branchId", selectedBranchId,
                "serviceId", serviceId == null ? 0L : serviceId,
                "resetCounts", resetCounts
        );
    }
}

@RestController
@RequiredArgsConstructor
class StaffTokenDeferAliasController {
    private final TokenService tokenService;

    @PostMapping("/api/staff/tokens/{id}/defer")
    public Token deferNotArrived(@PathVariable Long id) {
        return tokenService.deferNotArrived(TenantContext.getTenantId(), id);
    }
}