package com.queuewise.controller;

import com.queuewise.entity.Token;
import com.queuewise.repository.TokenRepository;
import com.queuewise.security.TenantContext;
import com.queuewise.service.TokenService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * DEVELOPER 3 - Staff Counter Operations (/api/staff/*)
 * LINKING NOTE: counterId & serviceId come from Dev 2; tenantId & branchId from Dev 1.
 * FRONTEND LINK: Used by dev3-queue-tokens/api/dispatchApi.js
 */
@RestController
@RequestMapping("/api/staff")
public class StaffDispatchController {

    @Autowired
    private TokenService tokenService;

    @Autowired
    private TokenRepository tokenRepository;

    @PostMapping("/counters/{id}/call-next")
    public ResponseEntity<Token> callNextToken(
            @PathVariable("id") Long counterId,
            @RequestParam(value = "tenantId", required = false) Long tenantId,
            @RequestParam("branchId") Long branchId,
            @RequestParam("serviceId") Long serviceId) {

        Token token = tokenService.callNextToken(resolveTenantId(tenantId), branchId, serviceId, counterId);
        return ResponseEntity.ok(token);
    }

    @PostMapping("/tokens/{id}/start")
    public ResponseEntity<Token> startService(
            @PathVariable("id") Long tokenId,
            @RequestParam(value = "tenantId", required = false) Long tenantId) {

        Token token = tokenService.startService(resolveTokenTenantId(tokenId, tenantId), tokenId);
        return ResponseEntity.ok(token);
    }

    @PostMapping("/tokens/{id}/complete")
    public ResponseEntity<Token> completeService(
            @PathVariable("id") Long tokenId,
            @RequestParam(value = "tenantId", required = false) Long tenantId) {

        Token token = tokenService.completeService(resolveTokenTenantId(tokenId, tenantId), tokenId);
        return ResponseEntity.ok(token);
    }

    private Long resolveTenantId(Long tenantId) {
        return tenantId != null ? tenantId : TenantContext.getTenantId();
    }

    private Long resolveTokenTenantId(Long tokenId, Long tenantId) {
        return tokenRepository.findById(tokenId)
                .map(Token::getTenantId)
                .filter(tokenTenantId -> tokenTenantId != null)
                .orElseGet(() -> resolveTenantId(tenantId));
    }
}
