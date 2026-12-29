
package com.queuewise.service;

import com.queuewise.common.exception.ActiveTokenAlreadyExistsException;
import com.queuewise.entity.Token;
import com.queuewise.repository.CustomerRepository;
import com.queuewise.repository.TokenRepository;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class TokenServiceBookingLimitTest {

    @Mock
    private TokenRepository tokenRepository;

    @Mock
    private CustomerRepository customerRepository;

    @Mock
    private WaitPredictionService waitPredictionService;

    @InjectMocks
    private TokenService tokenService;

    @Test
    void walkInAndOfflineSyncDoNotApplyTheOnlineDuplicateLimit() {

        LocalDateTime now = LocalDateTime.now();

        tokenService.ensureOnlineBookingAllowed(
                "WALK_IN", 1L, 2L, 3L, now
        );

        tokenService.ensureOnlineBookingAllowed(
                "OFFLINE_SYNC", 1L, 2L, 3L, now
        );

        verifyNoInteractions(tokenRepository);
    }

    @Test
    void onlineBookingOnlyLooksForActiveSameServiceTokensIssuedToday() {

        LocalDateTime now = LocalDateTime.of(2026, 12, 22, 10, 15);

        when(tokenRepository
                .findByTenantIdAndCustomerIdOrderByIssuedAtDesc(1L, 2L))
                .thenReturn(List.of());

        tokenService.ensureOnlineBookingAllowed(
                "ONLINE", 1L, 2L, 3L, now
        );

        verify(tokenRepository)
                .findByTenantIdAndCustomerIdOrderByIssuedAtDesc(1L, 2L);
    }

    @Test
    void activeSameServiceTicketProvidesDetailsForOneClickRecovery() {

        LocalDateTime now = LocalDateTime.now();

        Token existing = new Token();
        existing.setId(42L);
        existing.setTenantId(1L);
        existing.setCustomerId(2L);
        existing.setBranchId(7L);
        existing.setServiceId(3L);
        existing.setTokenNumber("GEN-042");
        existing.setStatus("READY");
        existing.setIssuedAt(now.minusMinutes(10));

        when(tokenRepository
                .findByTenantIdAndCustomerIdOrderByIssuedAtDesc(1L, 2L))
                .thenReturn(List.of(existing));

        ActiveTokenAlreadyExistsException exception = assertThrows(
                ActiveTokenAlreadyExistsException.class,
                () -> tokenService.ensureOnlineBookingAllowed(
                        "ONLINE", 1L, 2L, 3L, now
                )
        );

        assertEquals(42L, exception.getTokenId());
        assertEquals("GEN-042", exception.getTokenNo());
        assertEquals(7L, exception.getBranchId());

        verify(tokenRepository)
                .findByTenantIdAndCustomerIdOrderByIssuedAtDesc(1L, 2L);
    }
}
