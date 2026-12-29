package com.queuewise.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import jakarta.validation.constraints.Email;

public record PublicCustomerRegistrationRequest(
        @NotBlank @Size(min = 2, max = 100) String fullName,
        @NotBlank @Pattern(regexp = "[0-9]{10}", message = "Mobile phone number must be exactly 10 digits") String phone,
        @Email @Size(max = 150) @JsonProperty("email") String email) {
}
