package com.queuewise.service;

import com.queuewise.entity.ServiceEntity;
import com.queuewise.repository.ServiceRepository;
import com.queuewise.repository.TokenRepository;
import org.springframework.http.HttpStatus;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Set;
import java.time.LocalDate;
import java.time.LocalDateTime;

/**
 * DEVELOPER 2 - Service Catalog Service
 * LINKING NOTE: In schema.sql, tokens has ON DELETE CASCADE to services.
 * Test DELETE on service id=5 (DENT, 0 active tokens) rather than id=1 (GEN)!
 */
@Service
public class ServiceService {

    @Autowired
    private ServiceRepository serviceRepository;

    @Autowired
    private TokenRepository tokenRepository;

    public ServiceEntity insert(ServiceEntity service) {
        validateService(service, true);
        validateCapacitySettings(service);
        validateScheduleSettings(service);
        return serviceRepository.save(service);
    }

    public List<ServiceEntity> insertmany(List<ServiceEntity> services) {
        return serviceRepository.saveAll(services);
    }

    public ServiceEntity fetch(Long id) {
        ServiceEntity service = serviceRepository.findById(id).orElse(null);
        return service == null ? null : populateCapacity(service);
    }

    public List<ServiceEntity> fetchall() {
        return serviceRepository.findAll().stream().map(this::populateCapacity).toList();
    }

    public ServiceEntity update(Long id, ServiceEntity service) {
        validateService(service, false);
        validateCapacitySettings(service);
        ServiceEntity existing = serviceRepository.findById(id).orElse(null);
        if (existing != null) {
            if (service.getServiceCode() != null) existing.setServiceCode(service.getServiceCode());
            if (service.getServiceName() != null) existing.setServiceName(service.getServiceName());
            if (service.getDescription() != null) existing.setDescription(service.getDescription());
            if (service.getAvgServiceMins() != null) existing.setAvgServiceMins(service.getAvgServiceMins());
            if (service.getDailyCapacity() != null) existing.setDailyCapacity(service.getDailyCapacity());
            if (service.getWalkinReservePct() != null) existing.setWalkinReservePct(service.getWalkinReservePct());
            if (service.getRequiredDocs() != null) existing.setRequiredDocs(service.getRequiredDocs());
            if (service.getOptionalDocs() != null) existing.setOptionalDocs(service.getOptionalDocs());
            if (service.getIsActive() != null) existing.setIsActive(service.getIsActive());
            if (service.getOpenAllTime() != null) existing.setOpenAllTime(service.getOpenAllTime());
            if (Boolean.TRUE.equals(existing.getOpenAllTime())) {
                existing.setServiceOpenTime(null);
                existing.setServiceCloseTime(null);
                existing.setOnlineBookingOpenTime(null);
                existing.setOnlineBookingCloseTime(null);
            } else {
                if (service.getServiceOpenTime() != null) existing.setServiceOpenTime(service.getServiceOpenTime());
                if (service.getServiceCloseTime() != null) existing.setServiceCloseTime(service.getServiceCloseTime());
                if (service.getOnlineBookingOpenTime() != null) existing.setOnlineBookingOpenTime(service.getOnlineBookingOpenTime());
                if (service.getOnlineBookingCloseTime() != null) existing.setOnlineBookingCloseTime(service.getOnlineBookingCloseTime());
            }
            validateScheduleSettings(existing);
            return populateCapacity(serviceRepository.save(existing));
        }
        return null;
    }

    private ServiceEntity populateCapacity(ServiceEntity service) {
        LocalDate today = LocalDate.now();
        long issuedToday = tokenRepository.countByTenantIdAndBranchIdAndServiceIdAndStatusNotAndCapacityResetAtIsNullAndIssuedAtGreaterThanEqualAndIssuedAtLessThan(
                service.getTenantId(),
                service.getBranchId(),
                service.getId(),
                "CANCELLED",
                today.atStartOfDay(),
                today.plusDays(1).atStartOfDay()
        );
        int capacity = service.getDailyCapacity() == null ? 500 : service.getDailyCapacity();
        int remaining = (int) Math.max(0, capacity - issuedToday);
        service.setIssuedTodayCount(issuedToday);
        service.setRemainingCapacity(remaining);
        service.setAvailableSlots(remaining);
        return service;
    }

    private void validateService(ServiceEntity service, boolean inserting) {
        if (inserting && (service.getTenantId() == null || service.getTenantId() < 1)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "tenantId must be a positive number");
        }
        if (inserting && (service.getBranchId() == null || service.getBranchId() < 1)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "branchId must be a positive number");
        }
        if (inserting && (service.getServiceCode() == null || service.getServiceCode().isBlank())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "serviceCode is required");
        }
        if (inserting && (service.getServiceName() == null || service.getServiceName().isBlank())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "serviceName is required");
        }
        if (service.getServiceCode() != null) {
            String code = service.getServiceCode().trim().toUpperCase(java.util.Locale.ROOT);
            if (!code.matches("[A-Z0-9_-]{1,16}")) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "serviceCode must be 1-16 letters, numbers, hyphens, or underscores");
            }
            service.setServiceCode(code);
        }
        if (service.getServiceName() != null) {
            String name = service.getServiceName().trim();
            if (name.length() < 2 || name.length() > 100) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "serviceName must be between 2 and 100 characters");
            }
            service.setServiceName(name);
        }
        if (service.getAvgServiceMins() != null
                && (service.getAvgServiceMins() < 1 || service.getAvgServiceMins() > 240)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "avgServiceMins must be between 1 and 240");
        }
        if (service.getRequiredDocs() != null && service.getRequiredDocs().length() > 500) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "requiredDocs must be at most 500 characters");
        }
        if (service.getOptionalDocs() != null && service.getOptionalDocs().length() > 500) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "optionalDocs must be at most 500 characters");
        }
    }

    private void validateCapacitySettings(ServiceEntity service) {
        if (service.getDailyCapacity() != null && service.getDailyCapacity() < 1) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "dailyCapacity must be at least 1");
        }
        if (service.getWalkinReservePct() != null
                && (service.getWalkinReservePct() < 0 || service.getWalkinReservePct() > 100)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "walkinReservePct must be between 0 and 100");
        }
    }

    private void validateScheduleSettings(ServiceEntity service) {
        if (service.getOpenAllTime() == null) service.setOpenAllTime(true);
        if (Boolean.TRUE.equals(service.getOpenAllTime())) return;
        if (!validTimeRange(service.getServiceOpenTime(), service.getServiceCloseTime())) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Service desk open and close times are required, and close time must be after open time"
            );
        }
        if (!validTimeRange(service.getOnlineBookingOpenTime(), service.getOnlineBookingCloseTime())) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Online booking open and close times are required, and close time must be after open time"
            );
        }
    }

    private boolean validTimeRange(java.time.LocalTime open, java.time.LocalTime close) {
        return open != null && close != null && close.isAfter(open);
    }

    public ServiceEntity delete(Long id) {
        ServiceEntity existing = serviceRepository.findById(id).orElse(null);
        if (existing != null) {
            long activeTokens = tokenRepository.countByTenantIdAndBranchIdAndServiceIdAndStatusIn(
                    existing.getTenantId(),
                    existing.getBranchId(),
                    existing.getId(),
                    Set.of("BOOKED", "READY", "HOLD_DOCS", "CALLED", "IN_SERVICE", "NO_SHOW_GRACE")
            );
            if (activeTokens > 0) {
                throw new ResponseStatusException(
                        HttpStatus.CONFLICT,
                        "Cannot delete a service while active tokens are assigned to it"
                );
            }
            serviceRepository.deleteById(id);
            return existing;
        }
        return null;
    }
}
