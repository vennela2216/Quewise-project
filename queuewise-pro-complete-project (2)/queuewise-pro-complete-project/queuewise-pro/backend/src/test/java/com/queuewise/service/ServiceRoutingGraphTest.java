package com.queuewise.service;

import com.queuewise.entity.ServiceEdge;
import com.queuewise.entity.ServiceEntity;
import com.queuewise.repository.ServiceEdgeRepository;
import com.queuewise.security.TenantContext;
import com.queuewise.service.dsa.ServiceRoutingGraph;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ServiceRoutingGraphTest {

    @Mock
    private ServiceEdgeRepository serviceEdgeRepository;

    @Mock
    private ServiceRoutingGraph routingGraph;

    @InjectMocks
    private ServiceEdgeService serviceEdgeService;

    @AfterEach
    void clearTenantContext() {
        TenantContext.clear();
    }

    @Test
    void findsTheShortestMultiStepWalkAndWaitRoute() {
        ServiceRoutingGraph graph = new ServiceRoutingGraph();
        ServiceEntity vit = service(1L, "VIT");
        ServiceEntity lab = service(2L, "LAB");
        ServiceEntity doc = service(3L, "DOC");
        ServiceEntity alternative = service(4L, "ALT");

        Map<String, Object> route = graph.findOptimalPath(
                1L,
                3L,
                List.of(edge(1L, 2L, 2), edge(2L, 3L, 3), edge(1L, 4L, 20), edge(4L, 3L, 20)),
                List.of(vit, lab, doc, alternative),
                Map.of(1L, 4, 2L, 5, 3L, 10, 4L, 0)
        );

        assertEquals(List.of("VIT", "LAB", "DOC"), route.get("orderedServiceCodes"));
        assertEquals(24L, route.get("totalEstimatedMins"));
    }

    @Test
    void rejectsAddingAnEdgeThatWouldCreateACycle() {
        TenantContext.setTenantId(9L);
        ServiceEdge existing = edge(1L, 2L, 2);
        existing.setTenantId(9L);
        existing.setBranchId(4L);
        when(serviceEdgeRepository.findByTenantId(9L)).thenReturn(List.of(existing));
        when(routingGraph.wouldCreateCycle(List.of(existing), 2L, 1L)).thenReturn(true);
        ServiceEdge reverse = edge(2L, 1L, 2);
        reverse.setBranchId(4L);

        assertThrows(ResponseStatusException.class, () -> serviceEdgeService.insert(reverse));
    }

    private ServiceEntity service(Long id, String code) {
        ServiceEntity service = new ServiceEntity();
        service.setId(id);
        service.setServiceCode(code);
        service.setServiceName(code);
        return service;
    }

    private ServiceEdge edge(Long from, Long to, int walkMinutes) {
        ServiceEdge edge = new ServiceEdge();
        edge.setFromServiceId(from);
        edge.setToServiceId(to);
        edge.setTransitionWalkMins(walkMinutes);
        return edge;
    }
}
