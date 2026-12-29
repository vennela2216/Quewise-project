package com.queuewise.controller;

import com.queuewise.entity.Branch;
import com.queuewise.entity.Customer;
import com.queuewise.entity.Feedback;
import com.queuewise.entity.ServiceEntity;
import com.queuewise.entity.Token;
import com.queuewise.repository.BranchRepository;
import com.queuewise.repository.CustomerRepository;
import com.queuewise.repository.FeedbackRepository;
import com.queuewise.repository.ServiceRepository;
import com.queuewise.repository.TokenRepository;
import com.queuewise.security.TenantContext;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

@RestController
@RequestMapping("/api/admin/customers")
@RequiredArgsConstructor
public class AdminCustomerHistoryController {

    private final TokenRepository tokenRepository;
    private final CustomerRepository customerRepository;
    private final ServiceRepository serviceRepository;
    private final BranchRepository branchRepository;
    private final FeedbackRepository feedbackRepository;

    @GetMapping
    public List<Map<String, Object>> customerHistory(@RequestParam(required = false) Long branchId) {
        Long tenantId = TenantContext.getTenantId();
        if (branchId != null && branchRepository.findById(branchId)
                .filter(branch -> tenantId.equals(branch.getTenantId()))
                .isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Branch not found for this tenant");
        }

        List<Token> tokens = tokenRepository.findAll().stream()
                .filter(token -> tenantId.equals(token.getTenantId()))
                .filter(token -> branchId == null || branchId.equals(token.getBranchId()))
                .sorted((left, right) -> right.getIssuedAt().compareTo(left.getIssuedAt()))
                .toList();
        Map<Long, Customer> customers = new HashMap<>();
        customerRepository.findAllById(tokens.stream().map(Token::getCustomerId).distinct().toList())
                .stream()
                .filter(customer -> tenantId.equals(customer.getTenantId()))
                .forEach(customer -> customers.put(customer.getId(), customer));
        Map<Long, ServiceEntity> services = new HashMap<>();
        serviceRepository.findAll().stream()
                .filter(service -> tenantId.equals(service.getTenantId()))
                .forEach(service -> services.put(service.getId(), service));

        return tokens.stream().map(token -> {
            Customer customer = customers.get(token.getCustomerId());
            ServiceEntity service = services.get(token.getServiceId());
            Feedback feedback = feedbackRepository.findByTenantIdAndTokenId(tenantId, token.getId()).orElse(null);
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("customerId", token.getCustomerId());
            item.put("customerName", customer == null ? "Unknown customer" : customer.getFullName());
            item.put("phone", customer == null ? null : customer.getPhone());
            item.put("email", customer == null ? null : customer.getEmail());
            item.put("tokenId", token.getId());
            item.put("tokenNumber", token.getTokenNumber());
            item.put("serviceName", service == null ? "Unknown service" : service.getServiceName());
            item.put("serviceCode", service == null ? null : service.getServiceCode());
            item.put("source", "ONLINE".equalsIgnoreCase(token.getSource())
                    || "APPOINTMENT".equalsIgnoreCase(token.getSource()) ? "ONLINE" : "WALK-IN");
            item.put("priorityTier", token.getPriorityTier());
            item.put("issuedAt", token.getIssuedAt());
            item.put("calledAt", token.getCalledAt());
            item.put("completedAt", token.getCompletedAt());
            item.put("durationMinutes", serviceDuration(token.getServiceStartedAt(), token.getCompletedAt()));
            item.put("status", normalizeStatus(token.getStatus()));
            item.put("ratingGiven", feedback == null ? null : feedback.getRating());
            return item;
        }).toList();
    }

    private Double serviceDuration(LocalDateTime startedAt, LocalDateTime completedAt) {
        if (startedAt == null || completedAt == null || completedAt.isBefore(startedAt)) return null;
        return Math.round(Duration.between(startedAt, completedAt).toSeconds() / 6.0) / 10.0;
    }

    private String normalizeStatus(String status) {
        if (status == null) return "UNKNOWN";
        if (status.toUpperCase(java.util.Locale.ROOT).contains("NO_SHOW")) return "NO_SHOW";
        return status.toUpperCase(java.util.Locale.ROOT);
    }
}
