package com.queuewise.controller;

import com.queuewise.entity.ServiceEdge;
import com.queuewise.service.ServiceEdgeService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;

/**
 * DEVELOPER 2 - Service Routing Edges CRUD (/serviceedge/*)
 * LINKING NOTE: fromServiceId & toServiceId reference services.id (same branch).
 * FRONTEND LINK: Used by dev2-services-counters/api/serviceEdgeApi.js
 */
@RestController
@RequestMapping("/serviceedge")
public class ServiceEdgeController {

    @Autowired
    private ServiceEdgeService serviceEdgeService;

    @PostMapping("/insert")
    public ServiceEdge insert(@RequestBody ServiceEdge serviceEdge) {
        return serviceEdgeService.insert(serviceEdge);
    }

    @PostMapping("/insertmany")
    public List<ServiceEdge> insertmany(@RequestBody List<ServiceEdge> serviceEdges) {
        return serviceEdgeService.insertmany(serviceEdges);
    }

    @GetMapping("/fetch/{id}")
    public ServiceEdge fetch(@PathVariable Long id) {
        return serviceEdgeService.fetch(id);
    }

    @GetMapping("/fetchall")
    public List<ServiceEdge> fetchall() {
        return serviceEdgeService.fetchall();
    }

    @PutMapping("/update/{id}")
    public ServiceEdge update(@PathVariable Long id, @RequestBody ServiceEdge serviceEdge) {
        return serviceEdgeService.update(id, serviceEdge);
    }

    @DeleteMapping("/delete/{id}")
    public ServiceEdge delete(@PathVariable Long id) {
        return serviceEdgeService.delete(id);
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, String>> handleServiceEdgeError(ResponseStatusException exception) {
        return ResponseEntity.status(exception.getStatusCode())
                .body(Map.of("message", exception.getReason() == null ? "" : exception.getReason()));
    }
}
