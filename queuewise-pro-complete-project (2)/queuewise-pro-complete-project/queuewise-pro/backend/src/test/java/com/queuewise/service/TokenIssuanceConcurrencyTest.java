package com.queuewise.service;

import com.queuewise.repository.ServiceSequenceRepository;
import com.queuewise.entity.Branch;
import com.queuewise.entity.ServiceEntity;
import com.queuewise.entity.Tenant;
import com.queuewise.entity.Token;
import com.queuewise.repository.BranchRepository;
import com.queuewise.repository.CounterRepository;
import com.queuewise.repository.ServiceRepository;
import com.queuewise.repository.TenantRepository;
import com.queuewise.repository.TokenEventRepository;
import com.queuewise.repository.TokenRepository;
import com.queuewise.service.TokenReadinessCheckService;
import com.queuewise.websocket.QueueWebSocketPublisher;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.time.LocalTime;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

@DataJpaTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:token-sequence-test;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.sql.init.mode=never"
})
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import({ServiceSequenceService.class, TokenService.class})
class TokenIssuanceConcurrencyTest {

    @Autowired
    private TokenService tokenService;

    @Autowired
    private ServiceSequenceRepository serviceSequenceRepository;

    @MockitoBean
    private TokenRepository tokenRepository;
    @MockitoBean
    private TokenEventRepository tokenEventRepository;
    @MockitoBean
    private BranchRepository branchRepository;
    @MockitoBean
    private ServiceRepository serviceRepository;
    @MockitoBean
    private TenantRepository tenantRepository;
    @MockitoBean
    private CounterRepository counterRepository;
    @MockitoBean
    private NotificationService notificationService;
    @MockitoBean
    private QueueWebSocketPublisher queueWebSocketPublisher;
    @MockitoBean
    private TokenReadinessCheckService tokenReadinessCheckService;
    @MockitoBean
    private WaitPredictionService waitPredictionService;

    @BeforeEach
    void setUp() {
        Branch branch = new Branch();
        branch.setId(29L);
        branch.setTenantId(17L);
        branch.setIsActive(true);
        branch.setOpenTime(LocalTime.MIDNIGHT);
        branch.setCloseTime(LocalTime.of(23, 59));
        branch.setCutoffMinutes(0);
        when(branchRepository.findById(29L)).thenReturn(Optional.of(branch));

        ServiceEntity service = new ServiceEntity();
        service.setId(41L);
        service.setTenantId(17L);
        service.setBranchId(29L);
        service.setServiceCode("VIT");
        service.setServiceName("Vitals");
        service.setAvgServiceMins(8);
        service.setDailyCapacity(100);
        service.setWalkinReservePct(0);
        service.setIsActive(true);
        when(serviceRepository.findById(41L)).thenReturn(Optional.of(service));

        Tenant tenant = new Tenant();
        tenant.setId(17L);
        tenant.setVipEnabled(false);
        when(tenantRepository.findById(17L)).thenReturn(Optional.of(tenant));
        when(tokenRepository.countByTenantIdAndBranchIdAndServiceIdAndStatusNotAndCapacityResetAtIsNullAndIssuedAtGreaterThanEqualAndIssuedAtLessThan(
                org.mockito.ArgumentMatchers.eq(17L),
                org.mockito.ArgumentMatchers.eq(29L),
                org.mockito.ArgumentMatchers.eq(41L),
                anyString(),
                any(),
                any()
        )).thenReturn(0L);
        when(tokenRepository.countByTenantIdAndBranchIdAndServiceIdAndSourceInAndStatusNotAndCapacityResetAtIsNullAndIssuedAtGreaterThanEqualAndIssuedAtLessThan(
                org.mockito.ArgumentMatchers.eq(17L),
                org.mockito.ArgumentMatchers.eq(29L),
                org.mockito.ArgumentMatchers.eq(41L),
                anyList(),
                anyString(),
                any(),
                any()
        )).thenReturn(0L);
        when(tokenRepository.findFirstByTenantIdAndCustomerIdAndServiceIdAndStatusInAndIssuedAtGreaterThanEqualAndIssuedAtLessThanOrderByIssuedAtAsc(
                org.mockito.ArgumentMatchers.eq(17L),
                org.mockito.ArgumentMatchers.anyLong(),
                org.mockito.ArgumentMatchers.eq(41L),
                anyList(),
                any(),
                any()
        )).thenReturn(Optional.empty());
        when(tokenRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void concurrentOnlineAndWalkInIssuanceProducesTwentySequentialUniqueNumbers() throws Exception {
        int bookingCount = 20;
        ExecutorService executor = Executors.newFixedThreadPool(bookingCount);
        CountDownLatch ready = new CountDownLatch(bookingCount);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<Token>> bookings = new ArrayList<>();

        try {
            for (int i = 0; i < bookingCount; i++) {
                final String source = i % 2 == 0 ? "ONLINE" : "WALK_IN";
                final long customerId = 200L + i;
                bookings.add(executor.submit(() -> {
                    ready.countDown();
                    start.await();
                    return tokenService.issueToken(17L, 29L, 41L, customerId, "VIT", source);
                }));
            }

            ready.await();
            start.countDown();
            List<Token> issuedTokens = new ArrayList<>();
            for (Future<Token> booking : bookings) issuedTokens.add(booking.get());
            List<String> issued = issuedTokens.stream().map(Token::getTokenNumber).toList();

            assertEquals(bookingCount, issued.stream().distinct().count());
            assertEquals(10, issuedTokens.stream().filter(token -> "ONLINE".equals(token.getSource())).count());
            assertEquals(10, issuedTokens.stream().filter(token -> "WALK_IN".equals(token.getSource())).count());
            assertTrue(issuedTokens.stream().allMatch(token ->
                    token.getTokenNumber().matches("VIT-[OW][0-9]{3}")
                            && token.getTokenNumber().startsWith(
                                    "VIT-" + ("ONLINE".equals(token.getSource()) ? "O" : "W")
                            )));
            assertEquals(
                    java.util.stream.IntStream.rangeClosed(1, bookingCount).boxed().toList(),
                    issued.stream()
                            .map(number -> Integer.parseInt(number.substring(number.lastIndexOf('-') + 1).replaceFirst("^[OW]", "")))
                            .sorted()
                            .toList()
            );
            assertEquals(bookingCount, serviceSequenceRepository.findAll().get(0).getLastNumber());
        } finally {
            executor.shutdownNow();
        }
    }
}
