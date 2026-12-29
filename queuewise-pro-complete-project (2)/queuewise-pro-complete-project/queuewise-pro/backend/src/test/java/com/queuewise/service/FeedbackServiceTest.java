package com.queuewise.service;

import com.queuewise.entity.Feedback;
import com.queuewise.entity.Token;
import com.queuewise.repository.FeedbackRepository;
import com.queuewise.repository.TokenRepository;
import com.queuewise.security.TenantContext;
import com.queuewise.websocket.QueueWebSocketPublisher;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class FeedbackServiceTest {

    @Mock
    private FeedbackRepository feedbackRepository;

    @Mock
    private TokenRepository tokenRepository;

    @Mock
    private QueueWebSocketPublisher queueWebSocketPublisher;

    @InjectMocks
    private FeedbackService feedbackService;

    @AfterEach
    void clearTenantContext() {
        TenantContext.clear();
    }

    @Test
    void derivesFeedbackAssociationsFromTokenAndPublishesReadableTags() {
        TenantContext.setTenantId(12L);
        Token token = new Token();
        token.setId(45L);
        token.setTenantId(12L);
        token.setBranchId(7L);
        token.setServiceId(9L);
        token.setCounterId(11L);
        token.setCustomerId(13L);
        token.setStatus("COMPLETED");
        when(tokenRepository.findByTenantIdAndId(12L, 45L)).thenReturn(Optional.of(token));
        when(feedbackRepository.save(any(Feedback.class))).thenAnswer(invocation -> {
            Feedback saved = invocation.getArgument(0);
            saved.setId(81L);
            return saved;
        });

        Feedback result = feedbackService.insertForToken(45L, Map.of(
                "overallRating", 5,
                "tags", List.of("Fast Counter Service", "Helpful Staff"),
                "comments", "Very smooth experience!"
        ));

        assertEquals(12L, result.getTenantId());
        assertEquals(7L, result.getBranchId());
        assertEquals(9L, result.getServiceId());
        assertEquals(11L, result.getCounterId());
        assertEquals(13L, result.getCustomerId());
        assertEquals("[Fast Counter Service, Helpful Staff] Very smooth experience!", result.getComment());
        verify(queueWebSocketPublisher).publishBranchUpdate(12L, 7L, "FEEDBACK_SUBMITTED", Map.of(
                "feedbackId", 81L,
                "tokenId", 45L,
                "serviceId", 9L,
                "rating", 5
        ));
    }

    @Test
    void rejectsFeedbackUntilThePinnedTokenIsCompleted() {
        TenantContext.setTenantId(12L);
        Token token = new Token();
        token.setId(45L);
        token.setTenantId(12L);
        token.setStatus("IN_SERVICE");
        when(tokenRepository.findByTenantIdAndId(12L, 45L)).thenReturn(Optional.of(token));

        ResponseStatusException error = assertThrows(
                ResponseStatusException.class,
                () -> feedbackService.insertForToken(45L, Map.of("overallRating", 5))
        );

        assertEquals(HttpStatus.CONFLICT, error.getStatusCode());
        verify(feedbackRepository, never()).save(any(Feedback.class));
    }
}
