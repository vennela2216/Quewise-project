package com.queuewise.controller;

import com.queuewise.entity.Branch;
import com.queuewise.entity.ServiceEntity;
import com.queuewise.entity.Token;
import com.queuewise.repository.BranchRepository;
import com.queuewise.repository.CounterRepository;
import com.queuewise.repository.FeedbackRepository;
import com.queuewise.repository.ServiceRepository;
import com.queuewise.repository.TokenEventRepository;
import com.queuewise.repository.TokenRepository;
import com.queuewise.security.TenantContext;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class LiveAnalyticsControllerTest {

    @Mock
    private TokenRepository tokenRepository;
    @Mock
    private CounterRepository counterRepository;
    @Mock
    private FeedbackRepository feedbackRepository;
    @Mock
    private BranchRepository branchRepository;
    @Mock
    private ServiceRepository serviceRepository;
    @Mock
    private TokenEventRepository tokenEventRepository;

    @InjectMocks
    private LiveAnalyticsController controller;

    @AfterEach
    void clearTenantContext() {
        TenantContext.clear();
    }

    @Test
    void dashboardReportsCapacityRemainingAndDoesNotCountCancelledTokensAsOccupied() {
        Long tenantId = 12L;
        Long branchId = 34L;
        Long serviceId = 56L;
        TenantContext.setTenantId(tenantId);
        LocalDate today = LocalDate.now();
        LocalDateTime start = today.atStartOfDay();
        LocalDateTime end = today.plusDays(1).atStartOfDay();

        Branch branch = new Branch();
        branch.setId(branchId);
        branch.setIsActive(true);
        branch.setOpenTime(java.time.LocalTime.of(9, 0));
        branch.setCloseTime(java.time.LocalTime.of(18, 0));
        when(branchRepository.findByTenant_Id(tenantId)).thenReturn(List.of(branch));

        ServiceEntity service = new ServiceEntity();
        service.setId(serviceId);
        service.setTenantId(tenantId);
        service.setBranchId(branchId);
        service.setServiceName("Licensing");
        service.setServiceCode("LIC");
        service.setDailyCapacity(5);
        service.setIsActive(true);
        when(serviceRepository.findByTenantIdAndBranchId(tenantId, branchId)).thenReturn(List.of(service));

        Token cancelled = new Token();
        cancelled.setServiceId(serviceId);
        cancelled.setStatus("CANCELLED");
        cancelled.setIssuedAt(start.plusHours(10));
        Token completed = new Token();
        completed.setServiceId(serviceId);
        completed.setStatus("COMPLETED");
        completed.setIssuedAt(start.plusHours(10));
        when(tokenRepository
                .findByTenantIdAndBranchIdAndIssuedAtGreaterThanEqualAndIssuedAtLessThanOrderByIssuedAtAsc(
                        tenantId, branchId, start, end))
                .thenReturn(List.of(cancelled, completed));
        when(counterRepository.findByTenantIdAndBranchId(tenantId, branchId)).thenReturn(List.of());
        when(feedbackRepository.findByTenantIdAndBranchIdAndCreatedAtGreaterThanEqualAndCreatedAtLessThan(
                tenantId, branchId, start, end)).thenReturn(List.of());
        when(tokenEventRepository
                .findByTenantIdAndBranchIdAndCreatedAtGreaterThanEqualAndCreatedAtLessThan(
                        tenantId, branchId, start, end))
                .thenReturn(List.of());

        Map<String, Object> response = controller.dashboard(null);
        List<Map<String, Object>> breakdown = (List<Map<String, Object>>) response.get("serviceBreakdown");
        List<Map<String, Object>> hourlyHeatmap = (List<Map<String, Object>>) response.get("hourlyHeatmap");
        Map<String, Object> capacity = (Map<String, Object>) response.get("capacity");

        assertEquals(2L, breakdown.get(0).get("issuedToday"));
        assertEquals(1L, breakdown.get(0).get("capacityOccupied"));
        assertEquals(4L, breakdown.get(0).get("capacityRemaining"));
        assertEquals(4L, capacity.get("remainingToday"));
        assertEquals(10, hourlyHeatmap.size());
        assertEquals(9, hourlyHeatmap.get(0).get("hour"));
        assertEquals(18, hourlyHeatmap.get(9).get("hour"));
    }
}
