package com.queuewise.dto;

import jakarta.validation.constraints.Size;

public record EmergencyAnnouncementRequest(
        @Size(max = 500, message = "Announcement must be 500 characters or fewer") String message) {
}
