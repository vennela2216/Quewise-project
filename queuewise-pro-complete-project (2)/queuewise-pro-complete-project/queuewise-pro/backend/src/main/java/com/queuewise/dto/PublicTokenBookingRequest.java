package com.queuewise.dto;

import com.fasterxml.jackson.annotation.JsonFormat;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import java.time.LocalDate;

public record PublicTokenBookingRequest(
        @NotBlank @Pattern(regexp = "[1-9][0-9]*", message = "tenantId must be a positive number") String tenantId,
        @NotBlank @Pattern(regexp = "[1-9][0-9]*", message = "branchId must be a positive number") String branchId,
        @Pattern(regexp = "(?:[1-9][0-9]*|\\s*)", message = "serviceId must be a positive number") String serviceId,
        @NotBlank @Pattern(regexp = "[1-9][0-9]*", message = "customerId must be a positive number") String customerId,
        String serviceCode,
        @Pattern(regexp = "ONLINE|APPOINTMENT|WALK_IN|OFFLINE_SYNC", message = "Unsupported booking source") String source,
        @Pattern(regexp = "REGULAR|VIP|SENIOR_CITIZEN|PREGNANT|DISABLED", message = "Unsupported priority assistance category") String priorityTier,
        @JsonFormat(pattern = "yyyy-MM-dd") LocalDate bookingDate) {
}
