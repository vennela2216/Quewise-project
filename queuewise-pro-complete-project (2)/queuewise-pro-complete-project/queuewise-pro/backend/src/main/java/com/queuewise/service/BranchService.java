package com.queuewise.service;

import com.queuewise.entity.Branch;
import com.queuewise.entity.Tenant;
import com.queuewise.repository.BranchRepository;
import com.queuewise.repository.TokenRepository;
import com.queuewise.repository.TenantRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.math.BigDecimal;
import java.time.LocalTime;

/**
 * DEVELOPER 1 - Branch / Location Service
 * LINKING NOTE:
 *  - Dev 2 links services, service_edges, and counters to branch.id.
 *  - Dev 3 can call validateBranchAndQr(orgCode, branchId, qrToken) during QR arrival check-in.
 */
@Service
@RequiredArgsConstructor
public class BranchService {

    private final BranchRepository branchRepository;
    private final TenantRepository tenantRepository;
    private final RotatingQrService rotatingQrService;
    private final TokenRepository tokenRepository;

    private static final Set<String> ACTIVE_TOKEN_STATUSES = Set.of(
            "BOOKED", "READY", "HOLD_DOCS", "CALLED", "SERVING", "IN_SERVICE",
            "NO_SHOW_GRACE", "RECOVERY_QUEUED"
    );

    public Branch createBranch(Branch branch) {
        if (branch.getTenantId() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "tenantId is required");
        }
        Tenant tenant = tenantRepository.findById(branch.getTenantId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Tenant not found: " + branch.getTenantId()));
        branch.setTenant(tenant);
        if (branch.getCode() != null) {
            branch.setCode(branch.getCode().trim().toUpperCase());
        }
        if (branch.getName() == null || branch.getName().trim().length() < 2) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Branch name must be at least 2 characters");
        }
        if (branch.getCode() == null || branch.getCode().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Branch code is required");
        }
        if (!branch.getCode().matches("[A-Z0-9-]{1,32}")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Branch code must use 1-32 letters, numbers, or hyphens");
        }
        if (branch.getName().trim().length() > 120) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Branch name must be at most 120 characters");
        }
        if (branch.getAddress() == null || branch.getAddress().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Branch address is required");
        }
        if (branch.getAddress().trim().length() > 255) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Branch address must be at most 255 characters");
        }
        branch.setAddress(branch.getAddress().trim());
        if (branch.getOpenTime() == null) branch.setOpenTime(java.time.LocalTime.of(9, 0));
        if (branch.getCloseTime() == null) branch.setCloseTime(java.time.LocalTime.of(18, 0));
        if (branch.getCloseTime().compareTo(branch.getOpenTime()) <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Closing time must be after opening time");
        }
        if (branch.getLatitude() == null) branch.setLatitude(new BigDecimal("12.9716"));
        if (branch.getLongitude() == null) branch.setLongitude(new BigDecimal("77.5946"));
        if (branch.getQrSecret() == null || branch.getQrSecret().isBlank()) {
            branch.setQrSecret(UUID.randomUUID().toString().substring(0, 8));
        }
        if (branch.getGeofenceRadiusMeters() == null) branch.setGeofenceRadiusMeters(150);
        if (branch.getCutoffMinutes() == null) branch.setCutoffMinutes(15);
        if (branch.getIsActive() == null) branch.setIsActive(true);
        return branchRepository.save(branch);
    }

    public List<Branch> getBranchesByTenant(Long tenantId) {
        return branchRepository.findByTenant_Id(tenantId);
    }

    @Transactional
    public Branch updateOperatingHours(
            Long tenantId,
            Long branchId,
            LocalTime openTime,
            LocalTime closeTime,
            Integer cutoffMinutes) {
        if (openTime == null || closeTime == null || !closeTime.isAfter(openTime)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Closing time must be after opening time");
        }
        if (cutoffMinutes != null && cutoffMinutes < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Online booking cutoff cannot be negative");
        }
        Branch branch = getTenantBranch(tenantId, branchId);
        branch.setOpenTime(openTime);
        branch.setCloseTime(closeTime);
        branch.setCutoffMinutes(cutoffMinutes == null ? 0 : cutoffMinutes);
        return branchRepository.save(branch);
    }

    @Transactional
    public Branch setBranchStatus(Long tenantId, Long branchId, boolean isActive) {
        Branch branch = getTenantBranch(tenantId, branchId);
        branch.setIsActive(isActive);
        return branchRepository.save(branch);
    }

    @Transactional
    public void deleteBranch(Long tenantId, Long branchId) {
        Branch branch = getTenantBranch(tenantId, branchId);
        boolean hasActiveTokens = tokenRepository.findByTenantIdAndBranchIdOrderByIssuedAtAsc(tenantId, branchId)
                .stream()
                .anyMatch(token -> token.getStatus() != null && ACTIVE_TOKEN_STATUSES.contains(token.getStatus()));
        if (hasActiveTokens) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Branch cannot be deleted while active or serving tokens exist");
        }
        branchRepository.delete(branch);
    }

    private Branch getTenantBranch(Long tenantId, Long branchId) {
        Branch branch = branchRepository.findById(branchId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Branch not found"));
        if (!tenantId.equals(branch.getTenantId())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Branch not found");
        }
        return branch;
    }

    // Cross-developer helper for Dev 3 arrival verification
    public Branch validateBranchAndQr(String orgCode, Long branchId, String qrToken) {
        Branch branch = branchRepository.findByIdAndTenant_OrgCode(branchId, orgCode)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Branch not found for organization: " + orgCode));
        if (!Boolean.TRUE.equals(branch.getIsActive())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Branch is currently closed");
        }
        if (!rotatingQrService.isQrValid(branch, qrToken)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid or expired lobby QR code");
        }
        return branch;
    }
}
