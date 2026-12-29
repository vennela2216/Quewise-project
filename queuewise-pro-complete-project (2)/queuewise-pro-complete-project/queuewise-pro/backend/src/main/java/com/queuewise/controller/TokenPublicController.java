package com.queuewise.controller;

import com.queuewise.entity.Token;
import com.queuewise.entity.Customer;
import com.queuewise.entity.TokenEvent;
import com.queuewise.entity.WaitPrediction;
import com.queuewise.entity.Branch;
import com.queuewise.entity.Feedback;
import com.queuewise.entity.ServiceEntity;
import com.queuewise.repository.BranchRepository;
import com.queuewise.repository.TokenEventRepository;
import com.queuewise.repository.TokenRepository;
import com.queuewise.repository.CustomerRepository;
import com.queuewise.repository.CounterRepository;
import com.queuewise.repository.ServiceRepository;
import com.queuewise.service.RotatingQrService;
import com.queuewise.service.TokenReadinessCheckService;
import com.queuewise.service.TokenService;
import com.queuewise.service.WaitPredictionService;
import com.queuewise.service.NotificationService;
import com.queuewise.service.FeedbackService;
import com.queuewise.dto.PublicTokenBookingRequest;
import com.queuewise.dto.RecoverTokenRequest;
import com.queuewise.dto.RestoreTokenRequest;
import com.queuewise.dto.CancelTokenRequest;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;
import java.util.List;
import org.springframework.transaction.annotation.Transactional;

/**
 * DEVELOPER 3 - Public Token Endpoints (/api/public/tokens/*)
 * LINKING NOTE:
 *  - Expects tenantId & branchId (Dev 1), serviceId & serviceCode (Dev 2), customerId (Dev 4).
 *  - Seed customerId = 6 (Arjun Das) is free for testing new bookings.
 * FRONTEND LINK: Used by dev3-queue-tokens/api/tokenApi.js & predictionApi.js
 */
@RestController
@RequestMapping("/api/public/tokens")
public class TokenPublicController {

    @Autowired
    private TokenService tokenService;

    @Autowired
    private WaitPredictionService waitPredictionService;

    @Autowired
    private TokenRepository tokenRepository;

    @Autowired
    private CustomerRepository customerRepository;

    @Autowired
    private CounterRepository counterRepository;

    @Autowired
    private ServiceRepository serviceRepository;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private BranchRepository branchRepository;

    @Autowired
    private RotatingQrService rotatingQrService;

    @Autowired
    private TokenReadinessCheckService tokenReadinessCheckService;

    @Autowired
    private TokenEventRepository tokenEventRepository;

    @Autowired
    private NotificationService notificationService;

    @Autowired
    private FeedbackService feedbackService;

    @PostMapping("/book")
    public ResponseEntity<?> bookToken(@Valid @RequestBody PublicTokenBookingRequest request) {
        try {
            Long tenantId = Long.valueOf(request.tenantId());
            Long branchId = Long.valueOf(request.branchId());
            Long serviceId = request.serviceId() == null || request.serviceId().isBlank()
                    ? null : Long.valueOf(request.serviceId().trim());
            Long customerId = Long.valueOf(request.customerId());

            String serviceCode = request.serviceCode();
            if (serviceCode != null) serviceCode = serviceCode.trim().toUpperCase(java.util.Locale.ROOT);
            String source = request.source() == null ? "ONLINE" : request.source();
            String priorityTier = request.priorityTier() == null ? "REGULAR" : request.priorityTier();

            Token token = tokenService.issueToken(
                    tenantId,
                    branchId,
                    serviceId,
                    customerId,
                    serviceCode,
                    source,
                    priorityTier,
                    request.bookingDate()
            );

            return ResponseEntity.status(HttpStatus.CREATED).body(token);

        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(
                    Map.of(
                            "success", false,
                            "message", e.getMessage() != null ? e.getMessage() : "Invalid booking details"
                    )
            );
        }
    }

    @GetMapping("/{id}")
    public ResponseEntity<Map<String, Object>> getToken(
            @PathVariable("id") Long tokenId,
            @RequestParam("tenantId") Long tenantId) {
        Token token = tokenRepository.findByTenantIdAndId(tenantId, tokenId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Token not found"));
        Map<String, Object> result = new java.util.LinkedHashMap<>();
        result.put("id", token.getId());
        result.put("tenantId", token.getTenantId());
        result.put("branchId", token.getBranchId());
        result.put("serviceId", token.getServiceId());
        result.put("customerId", token.getCustomerId());
        result.put("tokenNumber", token.getTokenNumber());
        result.put("status", token.getStatus());
        result.put("counterId", token.getCounterId());
        result.put("counterLabel", token.getCounterId() == null
                ? null
                : counterRepository.findById(token.getCounterId()).map(item -> item.getCounterLabel()).orElse(null));
        result.put("priorityTier", token.getPriorityTier());
        result.put("source", token.getSource());
        result.put("issuedAt", token.getIssuedAt());
        result.put("arrivedAt", token.getArrivedAt());
        result.put("calledAt", token.getCalledAt());
        result.put("completedAt", token.getCompletedAt());
        result.put("isRoamLocked", token.getIsRoamLocked());
        result.put("roamUntil", token.getRoamUntil());
        result.put("snoozeCount", token.getSnoozeCount());
        result.put("recoveryCount", token.getRecoveryCount());
        result.put("graceExpiresAt", token.getGraceExpiresAt());
        return ResponseEntity.ok(result);
    }

    @PostMapping("/{id}/arrive")
    public ResponseEntity<Token> checkInToken(
            @PathVariable("id") Long tokenId,
            @RequestParam("tenantId") Long tenantId,
            @RequestParam(required = false) String qrToken,
            @RequestParam(required = false) Double latitude,
            @RequestParam(required = false) Double longitude) {

        Token bookedToken = tokenRepository.findByTenantIdAndId(tenantId, tokenId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Token not found"));
        tokenService.validateArrivalDate(bookedToken);
        Branch branch = branchRepository.findById(bookedToken.getBranchId())
                .filter(item -> tenantId.equals(item.getTenantId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Branch not found"));
        int radius = branch.getGeofenceRadiusMeters() == null
                ? 150
                : Math.min(150, branch.getGeofenceRadiusMeters());
        boolean verified = qrToken != null && rotatingQrService.isQrValid(branch, qrToken);
        if (!verified && latitude != null && longitude != null
                && branch.getLatitude() != null && branch.getLongitude() != null) {
            verified = rotatingQrService.haversineMeters(
                    latitude,
                    longitude,
                    branch.getLatitude().doubleValue(),
                    branch.getLongitude().doubleValue()
            ) <= radius;
        }
        if (!verified) {
            String message = branch.getLatitude() == null || branch.getLongitude() == null
                    ? "A valid lobby QR is required; GPS check-in is not configured for this branch"
                    : "Arrival requires a valid lobby QR or GPS within 150m";
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
        }
        Token token = tokenService.checkInToken(tenantId, tokenId);
        return ResponseEntity.ok(token);
    }

    @PostMapping("/recover")
    public ResponseEntity<Map<String, Object>> recoverTicket(@Valid @RequestBody RecoverTokenRequest request) {
        Long tenantId;
        Long branchId;

        try {
            tenantId = Long.valueOf(request.tenantId());
            branchId = Long.valueOf(request.branchId());
        } catch (IllegalArgumentException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid tenant or branch ID");
        }

        String tokenNumber = request.tokenNumber();
        String recoveryPin = request.recoveryPin();

        Token token = tokenService.recoverTicket(tenantId, branchId, tokenNumber, recoveryPin);
        ServiceEntity service = token.getServiceId() == null
                ? null
                : serviceRepository.findById(token.getServiceId())
                        .filter(item -> token.getTenantId().equals(item.getTenantId()))
                        .orElse(null);
        Map<String, Object> result = objectMapper.convertValue(
                token,
                new TypeReference<Map<String, Object>>() {}
        );
        Object serviceCode = result.get("serviceCode");
        if (serviceCode == null && service != null) {
            serviceCode = service.getServiceCode();
            result.put("serviceCode", serviceCode);
        }
        String serviceName = service == null ? null : service.getServiceName();
        if (serviceName == null || serviceName.isBlank()) {
            serviceName = serviceCode != null && !serviceCode.toString().isBlank()
                    ? serviceCode.toString()
                    : "Queue Service";
        }
        result.put("serviceName", serviceName);
        result.put("scheduledDate", token.getIssuedAt() == null ? null : token.getIssuedAt().toLocalDate());
        result.put("recoveryPin", token.getRecoveryPin());
        result.put("customerId", token.getCustomerId());
        result.put("visitorName", customerRepository.findById(token.getCustomerId())
                .filter(customer -> token.getTenantId().equals(customer.getTenantId()))
                .map(Customer::getFullName)
                .orElse("Visitor"));
        return ResponseEntity.ok(result);
    }

    @PostMapping("/{id}/cancel")
    public ResponseEntity<Token> cancelToken(
            @PathVariable("id") Long tokenId,
            @RequestParam("tenantId") Long tenantId,
            @Valid @RequestBody CancelTokenRequest request) {
        Token cancelled = tokenService.cancelPublicToken(tenantId, tokenId, request.recoveryPin());
        return ResponseEntity.ok(cancelled);
    }

    @PostMapping("/{id}/restore")
    public ResponseEntity<Token> restoreToken(
            @PathVariable("id") Long tokenId,
            @RequestParam("tenantId") Long tenantId,
            @Valid @RequestBody RestoreTokenRequest request) {
        Token restored = tokenService.restorePublicToken(tenantId, tokenId, request.recoveryPin());
        return ResponseEntity.ok(restored);
    }

    @PostMapping("/{id}/feedback")
    public ResponseEntity<Feedback> submitFeedback(
            @PathVariable("id") Long tokenId,
            @RequestBody Map<String, Object> request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(feedbackService.insertForToken(tokenId, request));
    }

    @PostMapping("/{id}/verify-docs")
    @Transactional
    public ResponseEntity<Token> verifyDocuments(
            @PathVariable("id") Long tokenId,
            @RequestParam("tenantId") Long tenantId,
            @RequestBody Map<String, List<String>> request) {
        Token token = tokenRepository.findByTenantIdAndId(tenantId, tokenId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Token not found"));
        String previousStatus = token.getStatus();
        boolean missingRequired = tokenReadinessCheckService.recordVisitorDocuments(
                token,
                request.getOrDefault("documents", List.of())
        );
        if (token.getArrivedAt() != null) {
            token.setStatus(missingRequired ? "HOLD_DOCS" : "READY");
        }
        Token saved = tokenRepository.save(token);

        TokenEvent event = new TokenEvent();
        event.setTenantId(saved.getTenantId());
        event.setBranchId(saved.getBranchId());
        event.setTokenId(saved.getId());
        event.setCounterId(saved.getCounterId());
        event.setEventType("DOCS_VERIFIED");
        event.setFromStatus(previousStatus);
        event.setToStatus(saved.getStatus());
        event.setMetadataJson("{\"missingRequired\":" + missingRequired + "}");
        tokenEventRepository.save(event);
        notificationService.publishTokenNotification(
                saved,
                "DOCS_VERIFIED",
                missingRequired ? "Documents still required" : "Documents verified",
                missingRequired
                        ? "Some required documents are missing for token " + saved.getTokenNumber() + "."
                        : "Required documents are verified for token " + saved.getTokenNumber() + "."
        );
        notificationService.notifyApproachingQueue(saved.getTenantId(), saved.getBranchId());
        return ResponseEntity.ok(saved);
    }

    @PostMapping("/{id}/eta")
    public ResponseEntity<WaitPrediction> calculateETA(
            @PathVariable("id") Long tokenId,
            @RequestParam("tenantId") Long tenantId) {

        WaitPrediction prediction = waitPredictionService.calculateWaitTime(tenantId, tokenId);
        return ResponseEntity.ok(prediction);
    }
}
