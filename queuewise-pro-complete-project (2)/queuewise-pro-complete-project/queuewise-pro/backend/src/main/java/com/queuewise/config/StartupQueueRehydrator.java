package com.queuewise.config;

import com.queuewise.entity.Counter;
import com.queuewise.entity.Token;
import com.queuewise.repository.CounterRepository;
import com.queuewise.repository.TokenRepository;
import com.queuewise.service.TokenService;
import com.queuewise.service.dsa.CounterRingManager;
import com.queuewise.service.dsa.InterleavedAgingScheduler;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.util.List;

@Slf4j
@Component
@RequiredArgsConstructor
@EnableScheduling
public class StartupQueueRehydrator {

    private static final List<String> ACTIVE_STATUSES = List.of(
            "BOOKED", "READY", "HOLD_DOCS", "CALLED", "SERVING",
            "IN_SERVICE", "NO_SHOW_GRACE", "RECOVERY_QUEUED"
    );

    private final TokenRepository tokenRepository;
    private final CounterRepository counterRepository;
    private final TokenService tokenService;
    private final InterleavedAgingScheduler agingScheduler;
    private final CounterRingManager counterRingManager;

    @EventListener(ApplicationReadyEvent.class)
    public void rehydrate() {
        tokenService.expirePreviousDayActiveTokens();
        LocalDate today = LocalDate.now();
        List<Token> activeTokens = tokenRepository.findByIssuedAtBetweenAndStatusInOrderByIssuedAtAsc(
                today.atStartOfDay(),
                today.plusDays(1).atStartOfDay().minusNanos(1),
                ACTIVE_STATUSES
        );
        for (Counter counter : counterRepository.findAll()) {
            tokenService.clearStaleCounterOccupancy(counter);
        }
        List<Counter> activeCounters = counterRepository.findByStatusIn(List.of("OPEN"));
        agingScheduler.rehydrate(activeTokens);
        counterRingManager.rehydrate(activeCounters);
        log.info("Rehydrated queue state: {} active tokens and {} open counters",
                activeTokens.size(), activeCounters.size());
    }
}
