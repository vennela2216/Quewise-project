package com.queuewise.service;

import com.queuewise.entity.ServiceEdge;
import com.queuewise.repository.ServiceEdgeRepository;
import com.queuewise.security.TenantContext;
import com.queuewise.service.dsa.ServiceRoutingGraph;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

@Service
public class ServiceEdgeService {

    @Autowired
    private ServiceEdgeRepository serviceEdgeRepository;

    @Autowired
    private ServiceRoutingGraph routingGraph;

    private static final String CYCLE_ERROR =
            "Cycle detected: cannot create circular workflow";

    public ServiceEdge insert(ServiceEdge serviceEdge) {
        prepareForTenant(serviceEdge);
        validateNoCycle(serviceEdge, serviceEdgeRepository.findByTenantId(serviceEdge.getTenantId()));
        return serviceEdgeRepository.save(serviceEdge);
    }

    public List<ServiceEdge> insertmany(List<ServiceEdge> serviceEdges) {
        Long tenantId = TenantContext.getTenantId();
        List<ServiceEdge> edgesToValidate = new ArrayList<>(serviceEdgeRepository.findByTenantId(tenantId));
        for (ServiceEdge edge : serviceEdges) {
            prepareForTenant(edge);
            validateNoCycle(edge, edgesToValidate);
            edgesToValidate.add(edge);
        }
        return serviceEdgeRepository.saveAll(serviceEdges);
    }

    public ServiceEdge fetch(Long id) {
        return serviceEdgeRepository.findByTenantIdAndId(TenantContext.getTenantId(), id).orElse(null);
    }

    public List<ServiceEdge> fetchall() {
        return serviceEdgeRepository.findByTenantId(TenantContext.getTenantId());
    }

    public ServiceEdge update(Long id, ServiceEdge serviceEdge) {
        ServiceEdge existing = serviceEdgeRepository.findByTenantIdAndId(TenantContext.getTenantId(), id).orElse(null);
        if (existing != null) {
            if (serviceEdge.getBranchId() != null) existing.setBranchId(serviceEdge.getBranchId());
            if (serviceEdge.getFromServiceId() != null) existing.setFromServiceId(serviceEdge.getFromServiceId());
            if (serviceEdge.getToServiceId() != null) existing.setToServiceId(serviceEdge.getToServiceId());
            if (serviceEdge.getTransitionWalkMins() != null) existing.setTransitionWalkMins(serviceEdge.getTransitionWalkMins());
            if (serviceEdge.getIsMandatory() != null) existing.setIsMandatory(serviceEdge.getIsMandatory());
            validateNoCycle(existing, serviceEdgeRepository.findByTenantId(existing.getTenantId()).stream()
                    .filter(edge -> !Objects.equals(edge.getId(), existing.getId()))
                    .toList());
            return serviceEdgeRepository.save(existing);
        }
        return null;
    }

    public ServiceEdge delete(Long id) {
        ServiceEdge existing = serviceEdgeRepository.findByTenantIdAndId(TenantContext.getTenantId(), id).orElse(null);
        if (existing != null) {
            serviceEdgeRepository.deleteById(id);
            return existing;
        }
        return null;
    }

    private void prepareForTenant(ServiceEdge edge) {
        edge.setTenantId(TenantContext.getTenantId());
        if (edge.getBranchId() == null) edge.setBranchId(1L);
    }

    private void validateNoCycle(ServiceEdge candidate, List<ServiceEdge> existingEdges) {
        List<ServiceEdge> branchEdges = existingEdges.stream()
                .filter(edge -> Objects.equals(edge.getTenantId(), candidate.getTenantId())
                        && Objects.equals(edge.getBranchId(), candidate.getBranchId()))
                .toList();
        if (routingGraph.wouldCreateCycle(
                branchEdges,
                candidate.getFromServiceId(),
                candidate.getToServiceId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, CYCLE_ERROR);
        }
    }
}
