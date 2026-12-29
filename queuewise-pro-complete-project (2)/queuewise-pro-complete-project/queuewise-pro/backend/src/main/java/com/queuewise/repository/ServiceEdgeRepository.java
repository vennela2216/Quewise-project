package com.queuewise.repository;

import com.queuewise.entity.ServiceEdge;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface ServiceEdgeRepository extends JpaRepository<ServiceEdge, Long> {
    List<ServiceEdge> findByTenantId(Long tenantId);

    Optional<ServiceEdge> findByTenantIdAndId(Long tenantId, Long id);
}
