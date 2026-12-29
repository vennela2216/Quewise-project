package com.queuewise.repository;

import com.queuewise.entity.Notification;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface NotificationRepository extends JpaRepository<Notification, Long> {
    boolean existsByTokenIdAndType(Long tokenId, String type);
    boolean existsByTokenIdAndTypeAndDeliveryChannel(Long tokenId, String type, String deliveryChannel);

    List<Notification> findByTenantIdAndBranchIdAndTokenIdOrderByCreatedAtDesc(
            Long tenantId,
            Long branchId,
            Long tokenId
    );
}
