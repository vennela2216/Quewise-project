package com.queuewise.service;

import com.queuewise.entity.Counter;
import com.queuewise.entity.ServiceEntity;
import com.queuewise.entity.Token;
import com.queuewise.entity.WaitPrediction;
import com.queuewise.repository.CounterRepository;
import com.queuewise.repository.ServiceRepository;
import com.queuewise.repository.TokenRepository;
import com.queuewise.repository.WaitPredictionRepository;
import com.queuewise.websocket.QueueWebSocketPublisher;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class WaitPredictionServiceTest {

    private static final Long TENANT_ID = 8L;
    private static final Long BRANCH_ID = 3L;
    private static final Long SERVICE_ID = 5L;

    @Mock
    private WaitPredictionRepository waitPredictionRepository;

    @Mock
    private TokenRepository tokenRepository;

    @Mock
    private ServiceRepository serviceRepository;

    @Mock
    private CounterRepository counterRepository;

    @Mock
    private QueueWebSocketPublisher queueWebSocketPublisher;

    @InjectMocks
    private WaitPredictionService waitPredictionService;

    private ServiceEntity service;
    private List<Token> todayTokens;
    private List<Counter> counters;

    @BeforeEach
    void setUp() {
        service = new ServiceEntity();
        service.setId(SERVICE_ID);
        service.setTenantId(TENANT_ID);
        service.setBranchId(BRANCH_ID);
        service.setAvgServiceMins(5);

        LocalDateTime now = LocalDateTime.now();
        Token called = token(1L, "CALLED", "GEN-004", 10, now.minusMinutes(4));
        Token priorityReady = token(2L, "READY", "GEN-002", 40, now.minusMinutes(3));
        Token normalReady = token(3L, "READY", "GEN-003", 10, now.minusMinutes(2));
        Token completed = token(4L, "COMPLETED", "GEN-001", 60, now.minusMinutes(30));
        todayTokens = List.of(normalReady, completed, priorityReady, called);

        Counter openCounter = new Counter();
        openCounter.setTenantId(TENANT_ID);
        openCounter.setBranchId(BRANCH_ID);
        openCounter.setServiceId(SERVICE_ID);
        openCounter.setStatus("OPEN");
        counters = List.of(openCounter);

        when(tokenRepository.findByTenantIdAndBranchIdAndIssuedAtGreaterThanEqualAndIssuedAtLessThanOrderByIssuedAtAsc(
                eq(TENANT_ID), eq(BRANCH_ID), any(LocalDateTime.class), any(LocalDateTime.class)
        )).thenAnswer(invocation -> todayTokens);
        when(counterRepository.findByTenantIdAndBranchId(TENANT_ID, BRANCH_ID))
                .thenAnswer(invocation -> counters);
        when(serviceRepository.findById(SERVICE_ID)).thenReturn(Optional.of(service));
        when(waitPredictionRepository.save(any(WaitPrediction.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));
    }

    @Test
    void usesConfiguredAverageAndOrdersActiveTokensByDispatchPriorityAndSequence() {
        waitPredictionService.recalculateAllActivePredictions(TENANT_ID, BRANCH_ID, SERVICE_ID);

        ArgumentCaptor<WaitPrediction> predictions = ArgumentCaptor.forClass(WaitPrediction.class);
        verify(waitPredictionRepository, org.mockito.Mockito.times(3)).save(predictions.capture());
        List<WaitPrediction> scheduled = predictions.getAllValues();

        assertEquals(1L, scheduled.get(0).getTokenId());
        assertEquals(0, scheduled.get(0).getPredictedWaitMinutes());
        assertEquals(0, scheduled.get(0).getWindowStartMinutes());
        assertEquals(5, scheduled.get(0).getWindowEndMinutes());

        assertEquals(2L, scheduled.get(1).getTokenId());
        assertEquals(5, scheduled.get(1).getPredictedWaitMinutes());
        assertEquals(5, scheduled.get(1).getWindowStartMinutes());
        assertEquals(10, scheduled.get(1).getWindowEndMinutes());

        assertEquals(3L, scheduled.get(2).getTokenId());
        assertEquals(10, scheduled.get(2).getPredictedWaitMinutes());
        assertEquals(10, scheduled.get(2).getWindowStartMinutes());
        assertEquals(15, scheduled.get(2).getWindowEndMinutes());
        scheduled.forEach(prediction -> assertEquals(5.0, prediction.getEmaServiceMinutes().doubleValue()));
        verify(queueWebSocketPublisher).publishBranchUpdate(
                eq(TENANT_ID), eq(BRANCH_ID), eq("PREDICTIONS_RECALCULATED"), any()
        );
    }

    @Test
    void dividesStartIntervalsByOpenCountersButKeepsWindowWidthAtConfiguredAverage() {
        Counter secondOpenCounter = new Counter();
        secondOpenCounter.setServiceId(SERVICE_ID);
        secondOpenCounter.setStatus("OPEN");
        counters = List.of(counters.get(0), secondOpenCounter);

        waitPredictionService.recalculateAllActivePredictions(TENANT_ID, BRANCH_ID, SERVICE_ID);

        ArgumentCaptor<WaitPrediction> predictions = ArgumentCaptor.forClass(WaitPrediction.class);
        verify(waitPredictionRepository, org.mockito.Mockito.times(3)).save(predictions.capture());
        List<WaitPrediction> scheduled = predictions.getAllValues();

        assertEquals(List.of(0, 3, 5), scheduled.stream().map(WaitPrediction::getPredictedWaitMinutes).toList());
        scheduled.forEach(prediction ->
                assertEquals(5, prediction.getWindowEndMinutes() - prediction.getWindowStartMinutes()));
    }

    @Test
    void fallsBackToFiveMinutesForMissingOrInvalidServiceAverage() {
        service.setAvgServiceMins(0);

        waitPredictionService.recalculateAllActivePredictions(TENANT_ID, BRANCH_ID, SERVICE_ID);

        ArgumentCaptor<WaitPrediction> prediction = ArgumentCaptor.forClass(WaitPrediction.class);
        verify(waitPredictionRepository, org.mockito.Mockito.times(3)).save(prediction.capture());
        assertEquals(5, prediction.getAllValues().get(0).getWindowEndMinutes()
                - prediction.getAllValues().get(0).getWindowStartMinutes());
    }

    private Token token(Long id, String status, String tokenNumber, int priority, LocalDateTime issuedAt) {
        Token token = new Token();
        token.setId(id);
        token.setTenantId(TENANT_ID);
        token.setBranchId(BRANCH_ID);
        token.setServiceId(SERVICE_ID);
        token.setStatus(status);
        token.setTokenNumber(tokenNumber);
        token.setEffectivePriorityScore(priority);
        token.setIssuedAt(issuedAt);
        return token;
    }
}
