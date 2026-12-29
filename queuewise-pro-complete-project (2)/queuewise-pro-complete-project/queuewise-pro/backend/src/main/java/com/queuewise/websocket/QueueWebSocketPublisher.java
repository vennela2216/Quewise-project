package com.queuewise.websocket;

import com.queuewise.entity.Token;
import lombok.RequiredArgsConstructor;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;

import java.util.Map;

@Component
@RequiredArgsConstructor
public class QueueWebSocketPublisher {

    private final SimpMessagingTemplate messagingTemplate;

    public void publishBranchUpdate(Long tenantId, Long branchId, String eventType, Object payload) {
        String topic = "/topic/tenant/" + tenantId + "/branch/" + branchId;
        messagingTemplate.convertAndSend(topic, Map.of(
                "eventType", eventType,
                "tenantId", tenantId,
                "branchId", branchId,
                "payload", publicPayload(payload)
        ));
    }

    private Object publicPayload(Object payload) {
        if (!(payload instanceof Token token)) return payload;
        Map<String, Object> safe = new java.util.LinkedHashMap<>();
        safe.put("id", token.getId());
        safe.put("tokenNumber", token.getTokenNumber());
        safe.put("status", token.getStatus());
        safe.put("counterId", token.getCounterId());
        safe.put("serviceId", token.getServiceId());
        safe.put("priorityTier", token.getPriorityTier());
        return safe;
    }
}
