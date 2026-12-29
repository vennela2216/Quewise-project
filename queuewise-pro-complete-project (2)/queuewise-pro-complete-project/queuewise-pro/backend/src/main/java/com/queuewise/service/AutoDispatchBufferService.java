package com.queuewise.service;

import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Map;
import java.util.concurrent.*;

@Service
public class AutoDispatchBufferService {

    private final ScheduledExecutorService scheduler = Executors.newScheduledThreadPool(2);
    private final Map<String, ScheduledFuture<?>> pendingTimers = new ConcurrentHashMap<>();
    private final Map<String, Instant> holdUntilByCounter = new ConcurrentHashMap<>();
    private final Map<String, Instant> dispatchAtByCounter = new ConcurrentHashMap<>();
    private final Map<String, Runnable> lastActionByCounter = new ConcurrentHashMap<>();

    public void holdNext(Long tenantId, Long branchId, Long counterId, int seconds) {
        String key = key(tenantId, branchId, counterId);
        Instant holdUntil = Instant.now().plusSeconds(Math.max(10, seconds));
        holdUntilByCounter.put(key, holdUntil);
        scheduleHoldExpiry(key, holdUntil);
    }

    public void cancelAutoDispatch(Long tenantId, Long branchId, Long counterId) {
        String key = key(tenantId, branchId, counterId);
        ScheduledFuture<?> pending = pendingTimers.remove(key);
        if (pending != null) pending.cancel(false);
        dispatchAtByCounter.remove(key);
        lastActionByCounter.remove(key);
    }

    public void scheduleAutoDispatch(Long tenantId, Long branchId, Long counterId, int delaySeconds, Runnable action) {
        String key = key(tenantId, branchId, counterId);
        lastActionByCounter.put(key, action);
        Instant holdUntil = holdUntilByCounter.get(key);
        if (holdUntil != null && Instant.now().isBefore(holdUntil)) {
            scheduleHoldExpiry(key, holdUntil);
            return;
        }
        if (holdUntil != null) holdUntilByCounter.remove(key, holdUntil);
        ScheduledFuture<?> prev = pendingTimers.remove(key);
        if (prev != null) prev.cancel(false);
        int delay = Math.max(1, delaySeconds);
        dispatchAtByCounter.put(key, Instant.now().plusSeconds(delay));
        ScheduledFuture<?> future = scheduler.schedule(() -> {
            pendingTimers.remove(key);
            dispatchAtByCounter.remove(key);
            Runnable scheduledAction = lastActionByCounter.remove(key);
            if (scheduledAction != null) scheduledAction.run();
        }, delay, TimeUnit.SECONDS);
        pendingTimers.put(key, future);
    }

    private void scheduleHoldExpiry(String key, Instant holdUntil) {
        ScheduledFuture<?> previous = pendingTimers.remove(key);
        if (previous != null) previous.cancel(false);
        dispatchAtByCounter.remove(key);
        long delayMillis = Math.max(1, holdUntil.toEpochMilli() - Instant.now().toEpochMilli());
        ScheduledFuture<?> future = scheduler.schedule(() -> {
            if (!holdUntilByCounter.remove(key, holdUntil)) return;
            pendingTimers.remove(key);
            dispatchAtByCounter.remove(key);
            Runnable action = lastActionByCounter.remove(key);
            if (action != null) action.run();
        }, delayMillis, TimeUnit.MILLISECONDS);
        pendingTimers.put(key, future);
    }

    public Map<String, Object> bufferState(Long tenantId, Long branchId, Long counterId) {
        String key = key(tenantId, branchId, counterId);
        Instant holdUntil = holdUntilByCounter.get(key);
        Instant dispatchAt = dispatchAtByCounter.get(key);
        boolean onHold = holdUntil != null && Instant.now().isBefore(holdUntil);
        long remainingDispatchSec = dispatchAt != null ? Math.max(0, dispatchAt.getEpochSecond() - Instant.now().getEpochSecond()) : 0;
        long remainingHoldSec = onHold ? Math.max(0, holdUntil.getEpochSecond() - Instant.now().getEpochSecond()) : 0;
        return Map.of(
                "counterId", counterId,
                "onHold", onHold,
                "remainingHoldSeconds", remainingHoldSec,
                "pendingAutoDispatch", remainingDispatchSec > 0,
                "remainingDispatchSeconds", remainingDispatchSec
        );
    }

    private String key(Long t, Long b, Long c) {
        return t + ":" + b + ":" + c;
    }
}
