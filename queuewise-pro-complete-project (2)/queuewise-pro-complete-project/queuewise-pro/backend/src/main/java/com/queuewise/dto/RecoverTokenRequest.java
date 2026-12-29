package com.queuewise.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

public record RecoverTokenRequest(
        @NotBlank @Pattern(regexp = "[1-9][0-9]*", message = "tenantId must be a positive number") String tenantId,
        @NotBlank @Pattern(regexp = "[1-9][0-9]*", message = "branchId must be a positive number") String branchId,
        @NotBlank @Pattern(regexp = "[A-Za-z0-9-]{1,24}", message = "Token number is invalid") String tokenNumber,
        @NotBlank @Pattern(regexp = "[0-9]{4}", message = "Recovery PIN must be exactly 4 digits") String recoveryPin) {
}
