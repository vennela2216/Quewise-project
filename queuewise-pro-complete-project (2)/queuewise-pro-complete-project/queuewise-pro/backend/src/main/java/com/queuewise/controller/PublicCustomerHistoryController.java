package com.queuewise.controller;

import com.queuewise.entity.Feedback;
import com.queuewise.entity.Customer;
import com.queuewise.entity.ServiceEntity;
import com.queuewise.entity.Token;
import com.queuewise.repository.CustomerRepository;
import com.queuewise.repository.FeedbackRepository;
import com.queuewise.repository.ServiceRepository;
import com.queuewise.repository.TokenRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/public/customers")
@RequiredArgsConstructor
public class PublicCustomerHistoryController {

    private final TokenRepository tokenRepository;
    private final CustomerRepository customerRepository;
    private final ServiceRepository serviceRepository;
    private final FeedbackRepository feedbackRepository;

    @GetMapping("/history")
    public List<Map<String, Object>> customerHistory(
            @RequestParam Long tenantId,
            @RequestParam Long customerId,
            @RequestParam Long tokenId,
            @RequestParam String phone,
            @RequestParam(required = false) String email,
            @RequestHeader("X-Token-Recovery-Pin") String recoveryPin) {
        verifyIdentity(tenantId, customerId, tokenId, phone, email, recoveryPin);

        Map<Long, ServiceEntity> services = new HashMap<>();
        serviceRepository.findAll().stream()
                .filter(service -> tenantId.equals(service.getTenantId()))
                .forEach(service -> services.put(service.getId(), service));
        return tokenRepository.findByTenantIdAndCustomerIdOrderByIssuedAtDesc(tenantId, customerId).stream()
                .filter(token -> !isStaffWalkIn(token))
                .map(token -> {
                    ServiceEntity service = services.get(token.getServiceId());
                    Feedback feedback = feedbackRepository.findByTenantIdAndTokenId(tenantId, token.getId())
                            .orElse(null);
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("tokenId", token.getId());
                    item.put("tokenNumber", token.getTokenNumber());
                    item.put("serviceName", service == null ? "Unknown service" : service.getServiceName());
                    item.put("scheduledDate", token.getIssuedAt().toLocalDate());
                    item.put("time", token.getIssuedAt().toLocalTime());
                    item.put("status", token.getStatus());
                    item.put("ratingGiven", feedback == null ? null : feedback.getRating());
                    return item;
                }).toList();
    }

    @GetMapping("/profile")
    public Map<String, Object> customerProfile(
            @RequestParam Long tenantId,
            @RequestParam Long customerId,
            @RequestParam Long tokenId,
            @RequestHeader("X-Token-Recovery-Pin") String recoveryPin) {
        Token proofToken = tokenRepository.findByTenantIdAndId(tenantId, tokenId)
                .filter(token -> customerId.equals(token.getCustomerId()))
                .filter(token -> !isStaffWalkIn(token))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Customer profile not found"));
        verifyRecoveryPin(proofToken, recoveryPin);
        Customer customer = customerRepository.findById(customerId)
                .filter(item -> tenantId.equals(item.getTenantId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Customer profile not found"));

        Map<String, Object> profile = new LinkedHashMap<>();
        profile.put("customerId", customer.getId());
        profile.put("fullName", customer.getFullName());
        profile.put("phone", customer.getPhone());
        profile.put("email", customer.getEmail());
        return profile;
    }

    private void verifyIdentity(
            Long tenantId,
            Long customerId,
            Long tokenId,
            String phone,
            String email,
            String recoveryPin) {
        Token proofToken = tokenRepository.findByTenantIdAndId(tenantId, tokenId)
                .filter(token -> customerId.equals(token.getCustomerId()))
                .filter(token -> !isStaffWalkIn(token))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Customer history not found"));
        verifyRecoveryPin(proofToken, recoveryPin);
        customerRepository.findById(customerId)
                .filter(item -> tenantId.equals(item.getTenantId()))
                .filter(item -> normalizePhone(item.getPhone()).equals(normalizePhone(phone)))
                .filter(item -> email == null || email.isBlank()
                        || normalizeEmail(item.getEmail()).equals(normalizeEmail(email)))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Customer history not found"));
    }

    private void verifyRecoveryPin(Token proofToken, String recoveryPin) {
        if (recoveryPin == null || !recoveryPin.matches("[0-9]{4}")
                || proofToken.getRecoveryPin() == null
                || !MessageDigest.isEqual(
                        proofToken.getRecoveryPin().getBytes(StandardCharsets.UTF_8),
                        recoveryPin.getBytes(StandardCharsets.UTF_8))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Recovery PIN does not match this token");
        }
    }

    private boolean isStaffWalkIn(Token token) {
        return "WALK_IN".equalsIgnoreCase(token.getSource())
                || "OFFLINE_SYNC".equalsIgnoreCase(token.getSource());
    }

    private String normalizePhone(String phone) {
        return phone == null ? "" : phone.replaceAll("\\D", "");
    }

    private String normalizeEmail(String email) {
        return email == null ? "" : email.trim().toLowerCase(java.util.Locale.ROOT);
    }
}
