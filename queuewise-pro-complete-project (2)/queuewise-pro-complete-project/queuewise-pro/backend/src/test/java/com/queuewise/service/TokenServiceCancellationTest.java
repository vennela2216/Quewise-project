package com.queuewise.service;

import com.queuewise.entity.Token;
import com.queuewise.entity.TokenEvent;
import com.queuewise.repository.CounterRepository;
import com.queuewise.repository.TokenEventRepository;
import com.queuewise.repository.TokenRepository;
import com.queuewise.repository.UserRepository;
import com.queuewise.websocket.QueueWebSocketPublisher;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class TokenServiceCancellationTest {

    @Mock
    private TokenRepository tokenRepository;

    @Mock
    private TokenEventRepository tokenEventRepository;

    @Mock
    private NotificationService notificationService;

    @Mock
    private QueueWebSocketPublisher queueWebSocketPublisher;

    @Mock
    private WaitPredictionService waitPredictionService;

    @Mock
    private CounterRepository counterRepository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private ServiceSequenceService serviceSequenceService;

    @InjectMocks
    private TokenService tokenService;

    @Test
    void cancellationRequiresPinAndPublishesQueueUpdate() {

        Token token = new Token();
        token.setId(5L);
        token.setTenantId(7L);
        token.setBranchId(9L);
        token.setRecoveryPin("1234");
        token.setStatus("READY");

        when(tokenRepository.findByTenantIdAndId(7L, 5L))
                .thenReturn(Optional.of(token));

        when(tokenRepository.save(any(Token.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        Token cancelled = tokenService.cancelPublicToken(7L, 5L, "1234");

        assertEquals("CANCELLED", cancelled.getStatus());

        verify(tokenEventRepository).save(any(TokenEvent.class));

        verify(queueWebSocketPublisher)
                .publishBranchUpdate(7L, 9L, "TOKEN_CANCELLED", cancelled);

        verify(notificationService).notifyApproachingQueue(7L, 9L);
    }

    @Test
    void cancellationAllowsTomorrowBookedTokenAndRefreshesItsQueuePredictions() {

        Token token = new Token();
        token.setId(5L);
        token.setTenantId(7L);
        token.setBranchId(9L);
        token.setServiceId(13L);
        token.setRecoveryPin("1234");
        token.setStatus("BOOKED");
        token.setIssuedAt(LocalDate.now().plusDays(1).atTime(9, 0));

        when(tokenRepository.findByTenantIdAndId(7L, 5L))
                .thenReturn(Optional.of(token));

        when(tokenRepository.save(any(Token.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        Token cancelled = tokenService.cancelPublicToken(7L, 5L, "1234");

        assertEquals("CANCELLED", cancelled.getStatus());

        verify(waitPredictionService)
                .refreshActivePredictions(7L, 9L, 13L);

        verify(queueWebSocketPublisher)
                .publishBranchUpdate(7L, 9L, "TOKEN_CANCELLED", cancelled);
    }

    @Test
    void cancellationRejectsPastTokenDate() {

        Token token = new Token();
        token.setRecoveryPin("1234");
        token.setStatus("READY");
        token.setIssuedAt(LocalDate.now().minusDays(1).atTime(9, 0));

        when(tokenRepository.findByTenantIdAndId(7L, 5L))
                .thenReturn(Optional.of(token));

        assertThrows(
                ResponseStatusException.class,
                () -> tokenService.cancelPublicToken(7L, 5L, "1234")
        );
    }

    @Test
    void cancellationRejectsInvalidRecoveryPin() {

        Token token = new Token();
        token.setRecoveryPin("1234");

        when(tokenRepository.findByTenantIdAndId(7L, 5L))
                .thenReturn(Optional.of(token));

        assertThrows(
                ResponseStatusException.class,
                () -> tokenService.cancelPublicToken(7L, 5L, "0000")
        );
    }

    @Test
    void arrivalRejectsTomorrowTokenBeforeCheckIn() {

        Token token = new Token();
        token.setIssuedAt(LocalDate.now().plusDays(1).atTime(9, 0));

        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> tokenService.validateArrivalDate(token)
        );

        // TokenService currently returns BAD_REQUEST for tomorrow's token.
        assertEquals(HttpStatus.BAD_REQUEST, exception.getStatusCode());

        assertTrue(exception.getReason().contains("Tomorrow"));
    }

    @Test
    void queueResetReleasesDailyCapacityWithoutErasingCompletedStatus() {

        Token completed = new Token();
        completed.setId(2L);
        completed.setStatus("COMPLETED");
        completed.setServiceId(13L);

        Token ready = new Token();
        ready.setId(3L);
        ready.setStatus("READY");
        ready.setServiceId(13L);

        when(tokenRepository
                .findByTenantIdAndBranchIdAndIssuedAtGreaterThanEqualAndIssuedAtLessThanOrderByIssuedAtAsc(
                        eq(7L),
                        eq(9L),
                        any(LocalDateTime.class),
                        any(LocalDateTime.class)
                ))
                .thenReturn(List.of(completed, ready));

        when(tokenRepository.save(any(Token.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        when(counterRepository.findByTenantIdAndBranchId(7L, 9L))
                .thenReturn(List.of());

        tokenService.resetTodayQueue(7L, 9L, null);

        assertEquals("COMPLETED", completed.getStatus());
        assertEquals("CANCELLED", ready.getStatus());

        assertNotNull(completed.getCapacityResetAt());
        assertNotNull(ready.getCapacityResetAt());

        verify(serviceSequenceService)
                .resetTodaySequences(7L, 9L, null);
    }

    @Test
    void restoreReturnsPreviouslyArrivedTokenToReadyQueueAndPublishesUpdate() {

        Token token = new Token();
        token.setId(5L);
        token.setTenantId(7L);
        token.setBranchId(9L);
        token.setCustomerId(11L);
        token.setServiceId(13L);
        token.setRecoveryPin("1234");
        token.setStatus("CANCELLED");

        LocalDateTime originalIssuedAt =
                LocalDate.now().atTime(12, 0).minusMinutes(10);

        token.setIssuedAt(originalIssuedAt);
        token.setArrivedAt(
                LocalDate.now().atTime(12, 0).minusMinutes(5)
        );
        token.setIsRoamLocked(true);
        token.setRoamUntil(LocalDateTime.now().plusMinutes(10));

        when(tokenRepository.findByTenantIdAndId(7L, 5L))
                .thenReturn(Optional.of(token));

        when(tokenRepository.save(any(Token.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        Token restored = tokenService.restorePublicToken(7L, 5L, "1234");

        assertEquals("READY", restored.getStatus());
        assertNotEquals(originalIssuedAt, restored.getIssuedAt());
        assertFalse(restored.getIsRoamLocked());
        assertNull(restored.getRoamUntil());

        verify(tokenEventRepository).save(any(TokenEvent.class));

        verify(queueWebSocketPublisher)
                .publishBranchUpdate(7L, 9L, "TOKEN_RESTORED", restored);
    }

    @Test
    void restoreReturnsNotYetArrivedTokenToBookedStatus() {

        Token token = new Token();
        token.setId(5L);
        token.setTenantId(7L);
        token.setBranchId(9L);
        token.setCustomerId(11L);
        token.setServiceId(13L);
        token.setRecoveryPin("1234");
        token.setStatus("CANCELLED");
        token.setIssuedAt(
                LocalDate.now().atTime(12, 0).minusMinutes(10)
        );

        when(tokenRepository.findByTenantIdAndId(7L, 5L))
                .thenReturn(Optional.of(token));

        when(tokenRepository.save(any(Token.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        Token restored = tokenService.restorePublicToken(7L, 5L, "1234");

        assertEquals("BOOKED", restored.getStatus());

        verify(queueWebSocketPublisher)
                .publishBranchUpdate(7L, 9L, "TOKEN_RESTORED", restored);
    }

    @Test
    void restoreRejectsInvalidRecoveryPin() {

        Token token = new Token();
        token.setRecoveryPin("1234");
        token.setStatus("CANCELLED");

        when(tokenRepository.findByTenantIdAndId(7L, 5L))
                .thenReturn(Optional.of(token));

        assertThrows(
                ResponseStatusException.class,
                () -> tokenService.restorePublicToken(7L, 5L, "0000")
        );
    }

    @Test
    void recoveryLookupRestoresCancelledToken() {

        Token token = new Token();
        token.setId(5L);
        token.setTenantId(7L);
        token.setBranchId(9L);
        token.setCustomerId(11L);
        token.setServiceId(13L);
        token.setTokenNumber("GEN-005");
        token.setRecoveryPin("1234");
        token.setStatus("CANCELLED");
        token.setIssuedAt(LocalDateTime.now().minusMinutes(10));

        when(tokenRepository.findByTenantIdAndBranchIdAndTokenNumberAndRecoveryPin(
                7L, 9L, "GEN-005", "1234"
        )).thenReturn(List.of(token));

        when(tokenRepository.findByTenantIdAndId(7L, 5L))
                .thenReturn(Optional.of(token));

        when(tokenRepository.save(any(Token.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        Token restored = tokenService.recoverTicket(
                7L, 9L, "GEN-005", "1234"
        );

        assertEquals("BOOKED", restored.getStatus());

        verify(queueWebSocketPublisher)
                .publishBranchUpdate(7L, 9L, "TOKEN_RESTORED", restored);
    }
}