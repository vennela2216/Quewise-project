package com.queuewise.service;

import com.queuewise.entity.Branch;
import com.queuewise.entity.Tenant;
import com.queuewise.repository.BranchRepository;
import com.queuewise.repository.TenantRepository;
import com.queuewise.repository.TokenRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.LocalTime;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class BranchServiceTest {

    @Mock
    private BranchRepository branchRepository;
    @Mock
    private TenantRepository tenantRepository;
    @Mock
    private TokenRepository tokenRepository;
    @Mock
    private RotatingQrService rotatingQrService;

    @InjectMocks
    private BranchService branchService;

    @Test
    void createBranchAppliesSafeDefaultsAndPreservesProvidedCoordinates() {
        Tenant tenant = new Tenant();
        tenant.setId(7L);
        when(tenantRepository.findById(7L)).thenReturn(Optional.of(tenant));
        when(branchRepository.save(org.mockito.ArgumentMatchers.any(Branch.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        Branch branch = new Branch();
        branch.setTenantId(7L);
        branch.setName("Central");
        branch.setCode("central");
        branch.setAddress("1 Central Street");
        branch.setLatitude(new BigDecimal("37.774900"));
        branch.setLongitude(new BigDecimal("-122.419400"));

        Branch created = branchService.createBranch(branch);

        assertEquals(new BigDecimal("37.774900"), created.getLatitude());
        assertEquals(new BigDecimal("-122.419400"), created.getLongitude());
        assertEquals(150, created.getGeofenceRadiusMeters());
        assertEquals(15, created.getCutoffMinutes());
        assertEquals(LocalTime.of(9, 0), created.getOpenTime());
        assertEquals(LocalTime.of(18, 0), created.getCloseTime());
    }

    @Test
    void createBranchDefaultsMissingCoordinates() {
        Tenant tenant = new Tenant();
        tenant.setId(7L);
        when(tenantRepository.findById(7L)).thenReturn(Optional.of(tenant));
        when(branchRepository.save(org.mockito.ArgumentMatchers.any(Branch.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        Branch branch = new Branch();
        branch.setTenantId(7L);
        branch.setName("Central");
        branch.setCode("central");
        branch.setAddress("1 Central Street");

        Branch created = branchService.createBranch(branch);

        assertEquals(new BigDecimal("12.9716"), created.getLatitude());
        assertEquals(new BigDecimal("77.5946"), created.getLongitude());
    }
}
