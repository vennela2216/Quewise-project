package com.queuewise.service;

import com.queuewise.entity.Token;
import com.queuewise.service.dsa.InterleavedAgingScheduler;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

class InterleavedAgingSchedulerTest {

    private final InterleavedAgingScheduler scheduler = new InterleavedAgingScheduler();

    @Test
    void emergencyPrecedesPriorityAndRegularVisitors() {
        Token regular = token(1L, "REGULAR", LocalDateTime.now());
        Token priority = token(2L, "VIP", LocalDateTime.now());
        Token emergency = token(3L, "EMERGENCY", LocalDateTime.now());

        assertEquals(emergency, scheduler.pickNextToken(1L, 2L,
                List.of(regular, priority, emergency), 1, true).orElseThrow());
    }

    @Test
    void dispatchesAtMostTwoPriorityVisitorsBeforeARegularVisitor() {
        Token firstPriority = token(1L, "SENIOR_CITIZEN", LocalDateTime.now());
        Token secondPriority = token(2L, "VIP", LocalDateTime.now());
        Token regular = token(3L, "REGULAR", LocalDateTime.now());
        List<Token> ready = new ArrayList<>(List.of(firstPriority, secondPriority, regular));

        assertEquals(firstPriority, scheduler.pickNextToken(1L, 2L, ready, 1, true).orElseThrow());
        ready.remove(firstPriority);
        assertEquals(secondPriority, scheduler.pickNextToken(1L, 2L, ready, 1, true).orElseThrow());
        ready.remove(secondPriority);
        assertEquals(regular, scheduler.pickNextToken(1L, 2L, ready, 1, true).orElseThrow());
    }

    @Test
    void appliesHardAgingBoostAfterFortyFiveMinutes() {
        Token regular = token(1L, "REGULAR", LocalDateTime.now().minusMinutes(45));

        assertEquals(105, scheduler.computeEffectivePriority(regular, 1, false));
    }

    private Token token(Long id, String tier, LocalDateTime issuedAt) {
        Token token = new Token();
        token.setId(id);
        token.setBranchId(1L);
        token.setServiceId(2L);
        token.setStatus("READY");
        token.setPriorityTier(tier);
        token.setEffectivePriorityScore(10);
        token.setIssuedAt(issuedAt);
        return token;
    }
}
