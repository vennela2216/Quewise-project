package com.queuewise.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.time.LocalTime;

@Data
@Entity
@Table(name = "services")
@AllArgsConstructor
@NoArgsConstructor
public class ServiceEntity {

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

    @Column(name = "code", nullable = false, length = 24)
    @NotBlank(message = "serviceCode is required")
    @Size(max = 16)
    @Pattern(regexp = "[A-Za-z0-9_-]{1,16}", message = "serviceCode must be 1-16 letters, numbers, hyphens, or underscores")
    private String serviceCode;

    @Column(name = "name", nullable = false, length = 100)
    @NotBlank(message = "serviceName is required")
    @Size(min = 2, max = 100)
    private String serviceName;

    @Column(name = "description", length = 255)
    @Size(max = 255)
    private String description;

    @Column(name = "avg_service_minutes", nullable = false)
    @NotNull(message = "avgServiceMins is required")
    @Min(value = 1, message = "avgServiceMins must be at least 1")
    @Max(value = 240, message = "avgServiceMins must be no more than 240")
    private Integer avgServiceMins;

    @Column(name = "daily_capacity", nullable = false)
    @Min(value = 1, message = "dailyCapacity must be at least 1")
    @Max(value = 100000, message = "dailyCapacity must be no more than 100000")
    private Integer dailyCapacity;

    @Column(name = "walkin_reserve_pct", nullable = false)
    @Min(value = 0, message = "walkinReservePct must be at least 0")
    @Max(value = 100, message = "walkinReservePct must be no more than 100")
    private Integer walkinReservePct;

    @Column(name = "required_docs", length = 500)
    @Size(max = 500)
    private String requiredDocs;

    @Column(name = "optional_docs", length = 500)
    @Size(max = 500)
    private String optionalDocs;

    @Column(name = "is_active", nullable = false)
    private Boolean isActive;

    @Column(name = "open_all_time", nullable = false)
    private Boolean openAllTime;

    @Column(name = "service_open_time")
    private LocalTime serviceOpenTime;

    @Column(name = "service_close_time")
    private LocalTime serviceCloseTime;

    @Column(name = "online_booking_open_time")
    private LocalTime onlineBookingOpenTime;

    @Column(name = "online_booking_close_time")
    private LocalTime onlineBookingCloseTime;

    @Column(name = "created_at", insertable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", insertable = false, updatable = false)
    private LocalDateTime updatedAt;

    @Transient
    private Long issuedTodayCount;

    @Transient
    private Integer remainingCapacity;

    @Transient
    private Integer availableSlots;

    @PrePersist
    public void setDefaults() {
        if (tenantId == null) tenantId = 1L;
        if (branchId == null) branchId = 1L;
        if (avgServiceMins == null) avgServiceMins = 8;
        if (dailyCapacity == null) dailyCapacity = 500;
        if (walkinReservePct == null) walkinReservePct = 20;
        if (isActive == null) isActive = true;
        if (openAllTime == null) openAllTime = true;
    }
}
