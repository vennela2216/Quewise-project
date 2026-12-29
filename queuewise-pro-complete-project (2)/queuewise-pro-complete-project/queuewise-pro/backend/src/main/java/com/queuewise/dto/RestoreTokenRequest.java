package com.queuewise.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

public record RestoreTokenRequest(
        @NotBlank @Pattern(regexp = "[0-9]{4}", message = "Recovery PIN must be exactly 4 digits") String recoveryPin) {
}
