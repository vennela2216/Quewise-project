package com.queuewise.repository;

import com.queuewise.entity.TokenReadinessCheck;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface TokenReadinessCheckRepository extends JpaRepository<TokenReadinessCheck, Long> {
    List<TokenReadinessCheck> findByTenantIdAndTokenId(Long tenantId, Long tokenId);

    void deleteByTenantIdAndTokenId(Long tenantId, Long tokenId);
}
