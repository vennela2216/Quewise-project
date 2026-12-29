package com.queuewise.repository;

import com.queuewise.entity.TokenEvent;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.List;

@Repository
public interface TokenEventRepository extends JpaRepository<TokenEvent, Long> {
    List<TokenEvent> findByTenantIdAndBranchIdAndCreatedAtGreaterThanEqualAndCreatedAtLessThan(
            Long tenantId,
            Long branchId,
            LocalDateTime start,
            LocalDateTime end
    );
}
