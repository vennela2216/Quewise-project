package com.queuewise.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record RegisterOrgRequest(
        @NotBlank
        @Size(min = 2, max = 32)
        @Pattern(regexp = "[A-Za-z0-9-]{2,32}", message = "orgCode must use 2-32 letters, numbers, or hyphens")
        String orgCode,
        @NotBlank @Size(min = 2, max = 120) String orgName,
        @Size(max = 32) String industryType,
        @Size(max = 1000) String uiLabelsJson,
        @NotBlank @Size(min = 2, max = 120) String branchName,
        @NotBlank @Size(min = 2, max = 255) String address,
        @NotBlank @Size(min = 2, max = 100) String fullName,
        @NotBlank @Email @Size(max = 150) String email,
        @NotBlank @Size(min = 6, max = 255) String password,
        @NotBlank @Pattern(regexp = "[0-9]{4}", message = "staffPin must be exactly 4 digits") String staffPin) {
}
