package com.queuewise.controller;

import com.queuewise.entity.Feedback;
import com.queuewise.security.TenantContext;
import com.queuewise.service.FeedbackService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;

@RestController
@RequestMapping("/api/feedback")
public class PublicFeedbackController {

    private final FeedbackService feedbackService;

    public PublicFeedbackController(FeedbackService feedbackService) {
        this.feedbackService = feedbackService;
    }

    @PostMapping
    public ResponseEntity<Feedback> submitFeedback(@RequestBody Map<String, Object> request) {
        Long tokenId = readRequiredId(request.get("tokenId"), "tokenId");
        Long requestTenantId = readRequiredId(request.get("tenantId"), "tenantId");
        Long tenantId = TenantContext.getTenantId();
        if (tenantId == null || !tenantId.equals(requestTenantId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Tenant does not match this feedback request");
        }
        Feedback saved = feedbackService.insertForToken(tokenId, request);
        return ResponseEntity.status(HttpStatus.CREATED).body(saved);
    }

    private Long readRequiredId(Object value, String fieldName) {
        try {
            long id = value instanceof Number number
                    ? number.longValue()
                    : Long.parseLong(String.valueOf(value));
            if (id <= 0) throw new NumberFormatException();
            return id;
        } catch (NumberFormatException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, fieldName + " must be a positive number");
        }
    }
}
