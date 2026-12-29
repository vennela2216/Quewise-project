package com.queuewise.controller;

import com.queuewise.entity.Branch;
import com.queuewise.entity.Customer;
import com.queuewise.entity.ServiceEntity;
import com.queuewise.entity.Tenant;
import com.queuewise.entity.Token;
import com.queuewise.entity.WaitPrediction;
import com.queuewise.dto.PublicCustomerRegistrationRequest;
import com.queuewise.dto.PublicOnlineBookingRequest;
import com.queuewise.repository.BranchRepository;
import com.queuewise.repository.CustomerRepository;
import com.queuewise.repository.ServiceRepository;
import com.queuewise.repository.TenantRepository;
import com.queuewise.service.TokenService;
import com.queuewise.service.WaitPredictionService;
import lombok.RequiredArgsConstructor;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/public/org")
@RequiredArgsConstructor
public class PublicOrganizationTokenController {

    private final TenantRepository tenantRepository;
    private final BranchRepository branchRepository;
    private final ServiceRepository serviceRepository;
    private final CustomerRepository customerRepository;
    private final TokenService tokenService;
    private final WaitPredictionService waitPredictionService;

    @PostMapping("/{orgCode}/customers")
    @Transactional
    public Map<String, Object> registerCustomer(
            @PathVariable String orgCode,
            @Valid @RequestBody PublicCustomerRegistrationRequest request) {
        Tenant tenant = tenantRepository.findByOrgCode(orgCode.trim().toUpperCase())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Organization not found"));
        String fullName = request.fullName().trim();
        String phone = request.phone().trim();

        Customer customer = customerRepository.findByTenantIdAndPhone(tenant.getId(), phone)
                .orElseGet(() -> {
                    Customer created = new Customer();
                    created.setTenantId(tenant.getId());
                    created.setFullName(fullName);
                    created.setPhone(phone);
                    return customerRepository.save(created);
                });
        if (request.email() != null && !request.email().isBlank()) {
            customer.setEmail(request.email().trim());
            customerRepository.save(customer);
        }

        return Map.of(
                "id", customer.getId(),
                "tenantId", tenant.getId(),
                "fullName", customer.getFullName()
        );
    }

    @PostMapping("/{orgCode}/tokens")
    @Transactional
    public Map<String, Object> bookOnline(
            @PathVariable String orgCode,
            @Valid @RequestBody PublicOnlineBookingRequest request) {
        Tenant tenant = tenantRepository.findByOrgCode(orgCode.trim().toUpperCase())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Organization not found"));
        Long branchId = request.branchId();
        Long serviceId = request.serviceId();
        Long customerId = request.customerId();
        String priorityTier = request.priorityTier() == null ? "REGULAR" : request.priorityTier();

        Branch branch = branchRepository.findById(branchId)
                .filter(item -> tenant.getId().equals(item.getTenantId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Branch not found for organization"));
        ServiceEntity service = serviceRepository.findByTenantIdAndBranchId(tenant.getId(), branchId).stream()
                .filter(item -> item.getId().equals(serviceId) && Boolean.TRUE.equals(item.getIsActive()))
                .findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Active service not found"));
        Customer customer = customerRepository.findById(customerId)
                .filter(item -> tenant.getId().equals(item.getTenantId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Customer not found for organization"));
        if (request.email() != null && !request.email().isBlank()) {
            customer.setEmail(request.email().trim());
            customerRepository.save(customer);
        }

        Token token = tokenService.issueToken(
                tenant.getId(),
                branch.getId(),
                service.getId(),
                customer.getId(),
                service.getServiceCode(),
                "ONLINE",
                priorityTier,
                request.bookingDate()
        );
        WaitPrediction prediction = waitPredictionService.calculateWaitTime(tenant.getId(), token.getId());

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("id", token.getId());
        response.put("tenantId", token.getTenantId());
        response.put("branchId", token.getBranchId());
        response.put("serviceId", token.getServiceId());
        response.put("customerId", token.getCustomerId());
        response.put("tokenNo", token.getTokenNumber());
        response.put("tokenNumber", token.getTokenNumber());
        response.put("recoveryPin", token.getRecoveryPin());
        response.put("status", token.getStatus());
        response.put("source", token.getSource());
        response.put("bookingDate", token.getIssuedAt().toLocalDate().toString());
        response.put("priorityTier", token.getPriorityTier());
        response.put("issuedAt", token.getIssuedAt());
        response.put("predictedWaitMinutes", prediction.getPredictedWaitMinutes());
        response.put("etaWindow", Map.of(
                "startMinutes", prediction.getWindowStartMinutes(),
                "endMinutes", prediction.getWindowEndMinutes()
        ));
        response.put("confidencePct", prediction.getConfidencePct());
        return response;
    }

}
