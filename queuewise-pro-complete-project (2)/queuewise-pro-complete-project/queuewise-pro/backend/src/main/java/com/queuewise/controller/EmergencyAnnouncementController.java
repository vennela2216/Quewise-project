package com.queuewise.controller;

import com.queuewise.dto.EmergencyAnnouncementRequest;
import com.queuewise.entity.Branch;
import com.queuewise.entity.Tenant;
import com.queuewise.entity.TenantAnnouncement;
import com.queuewise.repository.BranchRepository;
import com.queuewise.repository.TenantAnnouncementRepository;
import com.queuewise.repository.TenantRepository;
import com.queuewise.security.TenantContext;
import com.queuewise.websocket.QueueWebSocketPublisher;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequiredArgsConstructor
public class EmergencyAnnouncementController {

    private final TenantRepository tenantRepository;
    private final TenantAnnouncementRepository announcementRepository;
    private final BranchRepository branchRepository;
    private final QueueWebSocketPublisher queueWebSocketPublisher;

    @GetMapping("/api/public/org/{orgCode}/announcement")
    public Map<String, Object> getAnnouncement(@PathVariable String orgCode) {
        Tenant tenant = tenantRepository.findByOrgCode(orgCode.trim().toUpperCase())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Organization not found"));
        return announcementRepository.findByTenantId(tenant.getId())
                .map(this::announcementResponse)
                .orElseGet(() -> Map.of("message", ""));
    }

    @PutMapping("/api/admin/announcement")
    @Transactional
    public Map<String, Object> updateAnnouncement(@Valid @RequestBody EmergencyAnnouncementRequest request) {
        Long tenantId = TenantContext.getTenantId();
        String message = request.message() == null ? "" : request.message().trim();
        TenantAnnouncement announcement = announcementRepository.findByTenantId(tenantId).orElse(null);
        if (message.isEmpty()) {
            if (announcement != null) announcementRepository.delete(announcement);
        } else {
            if (announcement == null) {
                announcement = new TenantAnnouncement();
                announcement.setTenantId(tenantId);
            }
            announcement.setMessage(message);
            announcement = announcementRepository.save(announcement);
        }

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("message", message);
        payload.put("updatedAt", announcement == null ? null : announcement.getUpdatedAt());
        branchRepository.findByTenant_Id(tenantId).stream()
                .filter(branch -> Boolean.TRUE.equals(branch.getIsActive()))
                .map(Branch::getId)
                .forEach(branchId -> queueWebSocketPublisher.publishBranchUpdate(
                        tenantId,
                        branchId,
                        "LOBBY_ANNOUNCEMENT_UPDATED",
                        payload
                ));
        return payload;
    }

    private Map<String, Object> announcementResponse(TenantAnnouncement announcement) {
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("message", announcement.getMessage());
        response.put("updatedAt", announcement.getUpdatedAt());
        return response;
    }
}
