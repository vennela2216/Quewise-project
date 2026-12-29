package com.queuewise.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@Entity
@Table(name = "counters")
@AllArgsConstructor
@NoArgsConstructor
public class Counter {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "tenant_id", nullable = false)
    @NotNull(message = "tenantId is required")
    @Positive(message = "tenantId must be positive")
    private Long tenantId;

    @Column(name = "branch_id", nullable = false)
    @NotNull(message = "branchId is required")
    @Positive(message = "branchId must be positive")
    private Long branchId;

    @Column(name = "service_id", nullable = false)
    @NotNull(message = "serviceId is required")
    @Positive(message = "serviceId must be positive")
    private Long serviceId;

    @Column(name = "counter_code", nullable = false, length = 24)
    @NotBlank(message = "counterCode is required")
    @Size(max = 24)
    @Pattern(regexp = "[A-Za-z0-9-]{1,24}", message = "counterCode must use letters, numbers, or hyphens")
    private String counterCode;

    @Column(name = "counter_name", nullable = false, length = 80)
    @NotBlank(message = "counterLabel is required")
    @Size(min = 2, max = 80)
    private String counterLabel;

    @Column(name = "assigned_staff_id")
    private Long assignedStaffId;

    @Column(name = "status", nullable = false, length = 24)
    @Pattern(regexp = "OPEN|DRAINING|PAUSED|CLOSED", message = "Unsupported counter status")
    private String status;

    @Column(name = "is_wheelchair_accessible", nullable = false)
    private Boolean isWheelchairAccessible;

    @Column(name = "is_express_lane", nullable = false)
    private Boolean isExpressLane;

    @Column(name = "current_token_id")
    private Long currentTokenId;

    @Column(name = "updated_at", insertable = false, updatable = false)
    private LocalDateTime updatedAt;

    @PrePersist
    public void setDefaults() {
        if (tenantId == null) tenantId = 1L;
        if (branchId == null) branchId = 1L;
        if ((counterCode == null || counterCode.isBlank()) && counterLabel != null) {
            counterCode = counterLabel.trim().toUpperCase().replaceAll("[^A-Z0-9-]", "");
            if (counterCode.length() > 24) counterCode = counterCode.substring(0, 24);
        }
        if ((counterLabel == null || counterLabel.isBlank()) && counterCode != null) {
            counterLabel = counterCode;
        }
        if (status == null || status.isBlank()) status = "OPEN";
        if (isWheelchairAccessible == null) isWheelchairAccessible = false;
        if (isExpressLane == null) isExpressLane = false;
    }
}
