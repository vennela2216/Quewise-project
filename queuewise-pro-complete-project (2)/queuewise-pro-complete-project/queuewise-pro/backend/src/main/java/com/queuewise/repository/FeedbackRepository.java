package com.queuewise.repository;

import com.queuewise.entity.Feedback;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

@Repository
public interface FeedbackRepository extends JpaRepository<Feedback, Long> {
    List<Feedback> findByTenantIdOrderByCreatedAtDesc(Long tenantId);

    Optional<Feedback> findByTenantIdAndId(Long tenantId, Long id);

    Optional<Feedback> findByTenantIdAndTokenId(Long tenantId, Long tokenId);

    List<Feedback> findByTenantIdAndBranchIdAndCreatedAtGreaterThanEqualAndCreatedAtLessThan(
            Long tenantId,
            Long branchId,
            LocalDateTime start,
            LocalDateTime end
    );
}
