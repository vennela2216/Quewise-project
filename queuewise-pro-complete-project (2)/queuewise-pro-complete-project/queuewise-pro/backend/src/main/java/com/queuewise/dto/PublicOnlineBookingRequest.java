package com.queuewise.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Size;
import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.LocalDate;

public record PublicOnlineBookingRequest(
        @NotNull @Positive Long branchId,
        @NotNull @Positive Long serviceId,
        @NotNull @Positive Long customerId,
        @Pattern(regexp = "REGULAR|VIP|SENIOR_CITIZEN|PREGNANT|DISABLED", message = "Unsupported priority assistance category") String priorityTier,
        @JsonFormat(pattern = "yyyy-MM-dd") LocalDate bookingDate,
        @Email @Size(max = 150) @JsonProperty("email") String email) {
}
