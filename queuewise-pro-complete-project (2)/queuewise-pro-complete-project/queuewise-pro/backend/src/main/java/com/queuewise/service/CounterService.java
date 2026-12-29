package com.queuewise.service;

import com.queuewise.entity.Counter;
import com.queuewise.repository.CounterRepository;
import org.springframework.http.HttpStatus;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

@Service
public class CounterService {

    @Autowired
    private CounterRepository counterRepository;

    public Counter insert(Counter counter) {
        validateCounter(counter);
        counter.setCounterCode(counter.getCounterCode().trim().toUpperCase(java.util.Locale.ROOT));
        counter.setCounterLabel(counter.getCounterLabel().trim());
        return counterRepository.save(counter);
    }

    private void validateCounter(Counter counter) {
        if (counter.getTenantId() == null || counter.getTenantId() < 1) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "tenantId must be a positive number");
        }
        if (counter.getBranchId() == null || counter.getBranchId() < 1) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "branchId must be a positive number");
        }
        if (counter.getServiceId() == null || counter.getServiceId() < 1) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "serviceId must be a positive number");
        }
        if (counter.getCounterCode() == null || !counter.getCounterCode().trim().matches("[A-Za-z0-9-]{1,24}")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "counterCode must use 1-24 letters, numbers, or hyphens");
        }
        if (counter.getCounterLabel() == null
                || counter.getCounterLabel().trim().length() < 2
                || counter.getCounterLabel().trim().length() > 80) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "counterLabel must be between 2 and 80 characters");
        }
        if (counter.getStatus() != null
                && !List.of("OPEN", "DRAINING", "PAUSED", "CLOSED").contains(counter.getStatus())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported counter status");
        }
    }

    public List<Counter> insertmany(List<Counter> counters) {
        return counterRepository.saveAll(counters);
    }

    public Counter fetch(Long id) {
        return counterRepository.findById(id).orElse(null);
    }

    public List<Counter> fetchall() {
        return counterRepository.findAll();
    }

    public Counter update(Long id, Counter counter) {
        Counter existing = counterRepository.findById(id).orElse(null);
        if (existing != null) {
            if (counter.getBranchId() != null) existing.setBranchId(counter.getBranchId());
            if (counter.getServiceId() != null) existing.setServiceId(counter.getServiceId());
            if (counter.getAssignedStaffId() != null) existing.setAssignedStaffId(counter.getAssignedStaffId());
            if (counter.getCounterCode() != null) existing.setCounterCode(counter.getCounterCode());
            if (counter.getCounterLabel() != null) existing.setCounterLabel(counter.getCounterLabel());
            if (counter.getStatus() != null) existing.setStatus(counter.getStatus());
            if (counter.getIsWheelchairAccessible() != null) existing.setIsWheelchairAccessible(counter.getIsWheelchairAccessible());
            if (counter.getIsExpressLane() != null) existing.setIsExpressLane(counter.getIsExpressLane());
            if (counter.getCurrentTokenId() != null) existing.setCurrentTokenId(counter.getCurrentTokenId());
            validateCounter(existing);
            existing.setCounterCode(existing.getCounterCode().trim().toUpperCase(java.util.Locale.ROOT));
            existing.setCounterLabel(existing.getCounterLabel().trim());
            return counterRepository.save(existing);
        }
        return null;
    }

    public Counter delete(Long id) {
        Counter existing = counterRepository.findById(id).orElse(null);
        if (existing != null) {
            counterRepository.deleteById(id);
            return existing;
        }
        return null;
    }

    public Counter changeStatus(Long id, String status) {
        if (status == null || !List.of("OPEN", "DRAINING", "PAUSED", "CLOSED").contains(status)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported counter status");
        }
        Counter existing = counterRepository.findById(id).orElse(null);
        if (existing != null) {
            existing.setStatus(status);
            return counterRepository.save(existing);
        }
        return null;
    }
}
