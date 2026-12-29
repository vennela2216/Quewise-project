package com.queuewise.controller;

import com.queuewise.entity.Branch;
import com.queuewise.entity.Tenant;
import com.queuewise.service.BranchService;
import com.queuewise.service.RotatingQrService;
import com.queuewise.service.TenantService;
import lombok.RequiredArgsConstructor;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.bind.annotation.*;

import java.time.LocalTime;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Map;

/**
 * DEVELOPER 1 - Tenant, Branch & Rotating Lobby QR Endpoints (/api/*)
 * FRONTEND LINK:
 *  - Used by Dev 1: auth/admin/kiosk pages
 *  - Shared with Dev 2 & Dev 3: /api/tenants/{tenantId}/branches fills branch dropdowns
 */
@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class TenantBranchController {

    private final TenantService tenantService;
    private final BranchService branchService;
    private final RotatingQrService rotatingQrService;

    @PostMapping("/tenants")
    public Tenant createTenant(@Valid @RequestBody Tenant tenant) {
        return tenantService.createTenant(tenant);
    }

    @GetMapping("/tenants")
    public List<Tenant> getAllTenants() {
        return tenantService.getAllTenants();
    }

    @PostMapping("/branches")
    public Branch createBranch(@Valid @RequestBody Branch branch) {
        return branchService.createBranch(branch);
    }

    @GetMapping("/tenants/{tenantId}/branches")
    public List<Branch> getBranchesByTenant(@PathVariable Long tenantId) {
        return branchService.getBranchesByTenant(tenantId);
    }

    @PatchMapping("/admin/branches/{branchId}/hours")
    public Branch updateBranchHours(
            @PathVariable Long branchId,
            @RequestParam Long tenantId,
            @RequestBody Map<String, String> request) {
        try {
            LocalTime openTime = LocalTime.parse(request.getOrDefault("openTime", ""));
            LocalTime closeTime = LocalTime.parse(request.getOrDefault("closeTime", ""));
            int cutoffMinutes = Integer.parseInt(request.getOrDefault("cutoffMinutes", "0"));
            return branchService.updateOperatingHours(tenantId, branchId, openTime, closeTime, cutoffMinutes);
        } catch (DateTimeParseException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Opening and closing times must use HH:mm format");
        } catch (NumberFormatException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "cutoffMinutes must be a non-negative integer");
        }
    }

    @PatchMapping("/admin/branches/{branchId}/status")
    public Branch setBranchStatus(
            @PathVariable Long branchId,
            @RequestParam Long tenantId,
            @RequestBody Map<String, Boolean> request) {
        Boolean isActive = request.get("isActive");
        if (isActive == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "isActive is required");
        }
        return branchService.setBranchStatus(tenantId, branchId, isActive);
    }

    @DeleteMapping("/admin/branches/{branchId}")
    public ResponseEntity<Void> deleteBranch(
            @PathVariable Long branchId,
            @RequestParam Long tenantId) {
        branchService.deleteBranch(tenantId, branchId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/branches/{branchId}/qr")
    public Map<String, String> getBranchQr(@PathVariable Long branchId) {
        return Map.of("qrToken", rotatingQrService.generateBranchQrToken(branchId));
    }
}
