package com.queuewise.service;

import com.queuewise.entity.Notification;
import com.queuewise.entity.Customer;
import com.queuewise.entity.Token;
import com.queuewise.repository.CustomerRepository;
import com.queuewise.repository.NotificationRepository;
import com.queuewise.repository.TokenRepository;
import com.queuewise.websocket.QueueWebSocketPublisher;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.Map;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class NotificationService {

    private final NotificationRepository notificationRepository;
    private final TokenRepository tokenRepository;
    private final QueueWebSocketPublisher queueWebSocketPublisher;
    private final CustomerRepository customerRepository;
    private final EmailNotificationService emailNotificationService;

    @Transactional
    public void publishTokenEmail(Token token, String type, String title, String message) {
        if (notificationRepository.existsByTokenIdAndTypeAndDeliveryChannel(token.getId(), type, "EMAIL")) {
            return;
        }
        Customer customer = customerRepository.findById(token.getCustomerId())
                .filter(item -> token.getTenantId().equals(item.getTenantId()))
                .orElse(null);
        String recipient = customer == null || customer.getEmail() == null || customer.getEmail().isBlank()
                ? token.getCustomerEmail()
                : customer.getEmail();
        if (recipient == null || recipient.isBlank()) return;

        Notification notification = new Notification();
        notification.setTenantId(token.getTenantId());
        notification.setBranchId(token.getBranchId());
        notification.setTokenId(token.getId());
        notification.setCustomerId(token.getCustomerId());
        notification.setType(type);
        notification.setTitle(title);
        notification.setMessage(message.length() > 500 ? message.substring(0, 500) : message);
        notification.setDeliveryChannel("EMAIL");
        notification.setIsDelivered(false);
        notification.setIsAcknowledged(false);
        Notification saved = notificationRepository.save(notification);
        queueWebSocketPublisher.publishBranchUpdate(
                token.getTenantId(),
                token.getBranchId(),
                "CUSTOMER_NOTIFICATION",
                Map.of(
                        "id", saved.getId(),
                        "tokenId", token.getId(),
                        "type", type,
                        "title", title,
                        "message", saved.getMessage(),
                        "channel", "EMAIL"
                )
        );
        emailNotificationService.sendTokenEmailAsync(recipient, title, message);
    }

    @Transactional
    public void publishTokenNotification(Token token, String type, String title, String message) {
        if (notificationRepository.existsByTokenIdAndTypeAndDeliveryChannel(
                token.getId(), type, "IN_APP")) {
            return;
        }

        Notification notification = new Notification();
        notification.setTenantId(token.getTenantId());
        notification.setBranchId(token.getBranchId());
        notification.setTokenId(token.getId());
        notification.setCustomerId(token.getCustomerId());
        notification.setType(type);
        notification.setTitle(title);
        notification.setMessage(message);
        notification.setDeliveryChannel("IN_APP");
        notification.setIsDelivered(true);
        notification.setIsAcknowledged(false);
        Notification saved = notificationRepository.save(notification);
        queueWebSocketPublisher.publishBranchUpdate(
                token.getTenantId(),
                token.getBranchId(),
                "CUSTOMER_NOTIFICATION",
                Map.of(
                        "id", saved.getId(),
                        "tokenId", token.getId(),
                        "type", type,
                        "title", title,
                        "message", message
                )
        );
    }

    @Transactional
    public void notifyApproachingQueue(Long tenantId, Long branchId) {
        LocalDate today = LocalDate.now();
        List<Token> tokens = tokenRepository
                .findByTenantIdAndBranchIdAndIssuedAtGreaterThanEqualAndIssuedAtLessThanOrderByIssuedAtAsc(
                        tenantId,
                        branchId,
                        today.atStartOfDay(),
                        today.plusDays(1).atStartOfDay()
                );

        Map<Long, List<Token>> byService = tokens.stream()
                .filter(token -> "READY".equalsIgnoreCase(token.getStatus())
                        || "RECOVERY_QUEUED".equalsIgnoreCase(token.getStatus()))
                .filter(token -> !Boolean.TRUE.equals(token.getIsRoamLocked())
                        || token.getRoamUntil() == null
                        || !token.getRoamUntil().isAfter(LocalDateTime.now()))
                .collect(Collectors.groupingBy(Token::getServiceId));

        byService.values().forEach(queue -> {
            queue.sort(Comparator.comparing(Token::getEffectivePriorityScore,
                            Comparator.nullsFirst(Comparator.reverseOrder()))
                    .thenComparing(Token::getIssuedAt)
                    .thenComparing(Token::getId));
            for (int index = 0; index < queue.size(); index++) {
                if (index > 3) break;
                Token token = queue.get(index);
                publishTokenNotification(
                        token,
                        "LEAVE_NOW",
                        "Your turn is approaching",
                        index == 0
                                ? "You are next in line. Please prepare to return to the service counter."
                                : "You are about " + index + " spot(s) away. You can start heading back to the venue."
                );
                publishTokenEmail(
                        token,
                        "LEAVE_NOW",
                        "Your turn is approaching",
                        index == 0
                                ? "You are next in line. Please prepare to return to the service counter."
                                : "You are about " + index + " spot(s) away. You can start heading back to the venue."
                );
            }
        });
    }

    public Notification insert(Notification notification) {
        return notificationRepository.save(notification);
    }

    public List<Notification> insertMany(List<Notification> notificationList) {
        return notificationRepository.saveAll(notificationList);
    }

    public List<Notification> fetch() {
        return notificationRepository.findAll();
    }

    public Optional<Notification> fetchById(Long id) {
        return notificationRepository.findById(id);
    }

    public Notification update(Long id, Notification notification) {
        Notification existing = notificationRepository.findById(id).orElse(null);
        if (existing != null) {
            if (notification.getTitle() != null) existing.setTitle(notification.getTitle());
            if (notification.getMessage() != null) existing.setMessage(notification.getMessage());
            if (notification.getType() != null) existing.setType(notification.getType());
            if (notification.getDeliveryChannel() != null) existing.setDeliveryChannel(notification.getDeliveryChannel());
            if (notification.getIsDelivered() != null) existing.setIsDelivered(notification.getIsDelivered());
            if (notification.getIsAcknowledged() != null) existing.setIsAcknowledged(notification.getIsAcknowledged());
            if (notification.getAcknowledgedAt() != null) existing.setAcknowledgedAt(notification.getAcknowledgedAt());
            return notificationRepository.save(existing);
        }
        return null;
    }

    public void delete(Long id) {
        notificationRepository.deleteById(id);
    }
}
