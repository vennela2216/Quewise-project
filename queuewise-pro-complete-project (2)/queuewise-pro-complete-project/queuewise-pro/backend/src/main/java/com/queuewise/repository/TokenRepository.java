package com.queuewise.repository;

import com.queuewise.entity.Token;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.time.LocalDateTime;
import java.util.Collection;

@Repository
public interface TokenRepository extends JpaRepository<Token, Long> {

    List<Token> findByTenantIdAndBranchIdOrderByIssuedAtAsc(
            Long tenantId,
            Long branchId
    );

    List<Token> findByTenantIdAndCustomerIdOrderByIssuedAtDesc(Long tenantId, Long customerId);

    List<Token> findByTenantIdAndBranchIdAndIssuedAtGreaterThanEqualAndIssuedAtLessThanOrderByIssuedAtAsc(
            Long tenantId,
            Long branchId,
            LocalDateTime start,
            LocalDateTime end
    );

    List<Token> findByTenantIdAndBranchIdAndServiceIdAndStatusOrderByIssuedAtAsc(
            Long tenantId,
            Long branchId,
            Long serviceId,
            String status
    );

    Optional<Token> findByTenantIdAndId(
            Long tenantId,
            Long id
    );

    List<Token> findByTenantIdAndBranchIdAndTokenNumberAndRecoveryPin(
            Long tenantId,
            Long branchId,
            String tokenNumber,
            String recoveryPin
    );

    long countByTenantIdAndBranchIdAndServiceIdAndStatus(
            Long tenantId,
            Long branchId,
            Long serviceId,
            String status
    );

    long countByTenantIdAndBranchIdAndServiceIdAndStatusIn(
            Long tenantId,
            Long branchId,
            Long serviceId,
            Collection<String> statuses
    );

    long countByTenantIdAndCustomerIdAndStatusIn(
            Long tenantId,
            Long customerId,
            Collection<String> statuses
    );

    Optional<Token> findFirstByTenantIdAndCustomerIdAndServiceIdAndStatusInAndIssuedAtGreaterThanEqualAndIssuedAtLessThanOrderByIssuedAtAsc(
            Long tenantId,
            Long customerId,
            Long serviceId,
            Collection<String> statuses,
            LocalDateTime start,
            LocalDateTime end
    );

    long countByTenantIdAndBranchIdAndServiceIdAndIssuedAtGreaterThanEqualAndIssuedAtLessThan(
            Long tenantId,
            Long branchId,
            Long serviceId,
            LocalDateTime start,
            LocalDateTime end
    );

    long countByTenantIdAndBranchIdAndServiceIdAndStatusNotAndCapacityResetAtIsNullAndIssuedAtGreaterThanEqualAndIssuedAtLessThan(
            Long tenantId,
            Long branchId,
            Long serviceId,
            String status,
            LocalDateTime start,
            LocalDateTime end
    );

    long countByTenantIdAndBranchIdAndServiceIdAndSourceInAndIssuedAtGreaterThanEqualAndIssuedAtLessThan(
            Long tenantId,
            Long branchId,
            Long serviceId,
            Collection<String> sources,
            LocalDateTime start,
            LocalDateTime end
    );

    long countByTenantIdAndBranchIdAndServiceIdAndSourceInAndStatusNotAndCapacityResetAtIsNullAndIssuedAtGreaterThanEqualAndIssuedAtLessThan(
            Long tenantId,
            Long branchId,
            Long serviceId,
            Collection<String> sources,
            String status,
            LocalDateTime start,
            LocalDateTime end
    );

    Optional<Token> findByTenantIdAndClientSyncId(
            Long tenantId,
            String clientSyncId
    );

    List<Token> findByIssuedAtBetweenAndStatusInOrderByIssuedAtAsc(
            LocalDateTime start,
            LocalDateTime end,
            Collection<String> statuses
    );
}
