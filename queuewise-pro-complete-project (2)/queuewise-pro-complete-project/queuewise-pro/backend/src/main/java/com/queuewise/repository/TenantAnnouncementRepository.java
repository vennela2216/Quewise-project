package com.queuewise.repository;

import com.queuewise.entity.TenantAnnouncement;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface TenantAnnouncementRepository extends JpaRepository<TenantAnnouncement, Long> {
    Optional<TenantAnnouncement> findByTenantId(Long tenantId);
}
