package com.queuewise.service;

import com.queuewise.entity.Feedback;
import com.queuewise.entity.Token;
import com.queuewise.repository.FeedbackRepository;
import com.queuewise.repository.TokenRepository;
import com.queuewise.security.TenantContext;
import com.queuewise.websocket.QueueWebSocketPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Optional;

@Service
public class FeedbackService {

    @Autowired
    private FeedbackRepository feedbackRepository;

    @Autowired
    private TokenRepository tokenRepository;

    @Autowired
    private QueueWebSocketPublisher queueWebSocketPublisher;

    public Feedback insert(Feedback feedback) {
        Long tenantId = TenantContext.getTenantId();
        if (feedback.getTokenId() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "tokenId is required");
        }
        Token token = tokenRepository.findByTenantIdAndId(tenantId, feedback.getTokenId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Token not found"));
        if (!"COMPLETED".equalsIgnoreCase(token.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Feedback is only available for completed tokens");
        }
        if (feedbackRepository.findByTenantIdAndTokenId(tenantId, feedback.getTokenId()).isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Feedback was already submitted for this token");
        }
        if (feedback.getRating() == null || feedback.getRating() < 1 || feedback.getRating() > 5) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "rating must be between 1 and 5");
        }
        if (feedback.getWaitSatisfaction() != null
                && (feedback.getWaitSatisfaction() < 1 || feedback.getWaitSatisfaction() > 5)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "waitSatisfaction must be between 1 and 5");
        }
        if (feedback.getComment() != null && feedback.getComment().length() > 500) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "comment must be at most 500 characters");
        }
        if (token.getCustomerId() == null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Token has no customer record");
        }
        feedback.setTenantId(tenantId);
        feedback.setBranchId(token.getBranchId());
        feedback.setServiceId(token.getServiceId());
        feedback.setCounterId(token.getCounterId());
        feedback.setCustomerId(token.getCustomerId());
        Feedback saved = feedbackRepository.save(feedback);
        queueWebSocketPublisher.publishBranchUpdate(
                saved.getTenantId(),
                saved.getBranchId(),
                "FEEDBACK_SUBMITTED",
                java.util.Map.of(
                        "feedbackId", saved.getId(),
                        "tokenId", saved.getTokenId(),
                        "serviceId", saved.getServiceId(),
                        "rating", saved.getRating()
                )
        );
        return saved;
    }

    public Feedback insertForToken(Long tokenId, java.util.Map<String, Object> payload) {
        Object rawRating = payload.containsKey("overallRating")
                ? payload.get("overallRating")
                : payload.get("rating");
        Integer rating;
        try {
            rating = rawRating instanceof Number number
                    ? number.intValue()
                    : Integer.valueOf(String.valueOf(rawRating));
        } catch (NumberFormatException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "rating must be between 1 and 5");
        }

        Object rawComment = payload.containsKey("comments")
                ? payload.get("comments")
                : payload.get("comment");
        String comment = rawComment instanceof String value ? value.trim() : null;
        Object rawTags = payload.get("tags");
        List<String> tags = rawTags instanceof List<?> values
                ? values.stream().map(String::valueOf).map(String::trim).filter(value -> !value.isBlank()).toList()
                : List.of();
        if (!tags.isEmpty()) {
            String tagPrefix = "[" + String.join(", ", tags) + "]";
            if (comment == null || !comment.startsWith(tagPrefix)) {
                comment = tagPrefix + (comment == null || comment.isBlank() ? "" : " " + comment);
            }
        }
        if (comment != null && comment.length() > 500) {
            comment = comment.substring(0, 500);
        }

        Feedback feedback = new Feedback();
        feedback.setTokenId(tokenId);
        feedback.setRating(rating);
        feedback.setWaitSatisfaction(rating);
        feedback.setComment(comment);
        return insert(feedback);
    }

    public List<Feedback> insertMany(List<Feedback> feedbackList) {
        return feedbackList.stream().map(this::insert).toList();
    }

    public List<Feedback> fetch() {
        return feedbackRepository.findByTenantIdOrderByCreatedAtDesc(TenantContext.getTenantId());
    }

    public Optional<Feedback> fetchById(Long id) {
        return feedbackRepository.findByTenantIdAndId(TenantContext.getTenantId(), id);
    }

    public Feedback update(Long id, Feedback feedback) {
        Feedback existing = feedbackRepository.findByTenantIdAndId(TenantContext.getTenantId(), id).orElse(null);
        if (existing != null) {
            if (feedback.getRating() != null) existing.setRating(feedback.getRating());
            if (feedback.getWaitSatisfaction() != null) existing.setWaitSatisfaction(feedback.getWaitSatisfaction());
            if (feedback.getComment() != null) existing.setComment(feedback.getComment());
            return feedbackRepository.save(existing);
        }
        return null;
    }

    public void delete(Long id) {
        feedbackRepository.findByTenantIdAndId(TenantContext.getTenantId(), id)
                .ifPresent(feedbackRepository::delete);
    }
}
