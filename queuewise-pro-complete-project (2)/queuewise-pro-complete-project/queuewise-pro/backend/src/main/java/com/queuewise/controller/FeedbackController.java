package com.queuewise.controller;

import com.queuewise.entity.Feedback;
import com.queuewise.entity.Token;
import com.queuewise.entity.Customer;
import com.queuewise.entity.ServiceEntity;
import com.queuewise.entity.Counter;
import com.queuewise.repository.CounterRepository;
import com.queuewise.repository.CustomerRepository;
import com.queuewise.repository.ServiceRepository;
import com.queuewise.repository.TokenRepository;
import com.queuewise.security.TenantContext;
import com.queuewise.service.FeedbackService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Optional;

/**
 * DEVELOPER 4 - Post-Visit Feedback CRUD (/feedback/*)
 * LINKING NOTE: tokenId (UNIQUE!) references Dev 3's tokens.id (seed token id=7 has no feedback yet).
 * FRONTEND LINK: Used by dev4-analytics-feedback/api/feedbackApi.js
 */
@RestController
@RequestMapping("/feedback")
public class FeedbackController {

    @Autowired
    private FeedbackService feedbackService;

    @Autowired
    private TokenRepository tokenRepository;

    @Autowired
    private CustomerRepository customerRepository;

    @Autowired
    private ServiceRepository serviceRepository;

    @Autowired
    private CounterRepository counterRepository;

    @PostMapping("/insert")
    public Feedback insert(@RequestBody Feedback feedback) {
        return feedbackService.insert(feedback);
    }

    @PostMapping("/insertmany")
    public List<Feedback> insertMany(@RequestBody List<Feedback> feedbackList) {
        List<Feedback> saved = feedbackService.insertMany(feedbackList);
        return saved;
    }

    @GetMapping("/fetch")
    public List<Feedback> fetch() {
        return feedbackService.fetch();
    }

    @GetMapping("/feed")
    public List<java.util.Map<String, Object>> feed() {
        Long tenantId = TenantContext.getTenantId();
        return feedbackService.fetch().stream()
                .map(feedback -> feedItem(tenantId, feedback))
                .toList();
    }

    @GetMapping("/fetchbyid/{id}")
    public Optional<Feedback> fetchById(@PathVariable Long id) {
        return feedbackService.fetchById(id);
    }

    @PutMapping("/update/{id}")
    public Feedback update(@PathVariable Long id, @RequestBody Feedback feedback) {
        return feedbackService.update(id, feedback);
    }

    @DeleteMapping("/delete/{id}")
    public String delete(@PathVariable Long id) {
        feedbackService.delete(id);
        return "Feedback deleted successfully";
    }

    private java.util.Map<String, Object> feedItem(Long tenantId, Feedback feedback) {
        Token token = tokenRepository.findByTenantIdAndId(tenantId, feedback.getTokenId()).orElse(null);
        Customer customer = token == null ? null : customerRepository.findById(token.getCustomerId())
                .filter(item -> tenantId.equals(item.getTenantId()))
                .orElse(null);
        ServiceEntity service = serviceRepository.findById(feedback.getServiceId())
                .filter(item -> tenantId.equals(item.getTenantId())
                        && feedback.getBranchId().equals(item.getBranchId()))
                .orElse(null);
        Counter counter = feedback.getCounterId() == null
                ? null
                : counterRepository.findById(feedback.getCounterId())
                        .filter(item -> tenantId.equals(item.getTenantId())
                                && feedback.getBranchId().equals(item.getBranchId()))
                        .orElse(null);

        java.util.Map<String, Object> item = new java.util.LinkedHashMap<>();
        item.put("id", feedback.getId());
        item.put("tenantId", feedback.getTenantId());
        item.put("branchId", feedback.getBranchId());
        item.put("tokenId", feedback.getTokenId());
        item.put("tokenNumber", token == null ? null : token.getTokenNumber());
        item.put("serviceId", feedback.getServiceId());
        item.put("serviceName", service == null ? null : service.getServiceName());
        item.put("counterId", feedback.getCounterId());
        item.put("counterLabel", counter == null ? null : counter.getCounterLabel());
        item.put("staffUserId", counter == null ? null : counter.getAssignedStaffId());
        item.put("customerId", feedback.getCustomerId());
        item.put("visitorName", customer == null ? null : customer.getFullName());
        item.put("rating", feedback.getRating());
        item.put("overallRating", feedback.getRating());
        item.put("waitSatisfaction", feedback.getWaitSatisfaction());
        item.put("comment", feedback.getComment());
        item.put("comments", feedback.getComment());
        item.put("createdAt", feedback.getCreatedAt());
        return item;
    }
}
