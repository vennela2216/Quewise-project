package com.queuewise.entity;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.LocalTime;

@Getter
@Setter
@Entity
@Table(name = "branches")
public class Branch extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "tenant_id", nullable = false)
    @JsonIgnore
    private Tenant tenant;

    @Transient
    @NotNull(message = "tenantId is required")
    @Positive(message = "tenantId must be positive")
    private Long tenantId;

    public Long getTenantId() {
        return tenantId != null ? tenantId : (tenant != null ? tenant.getId() : null);
    }

    @Column(nullable = false, length = 32)
    @NotBlank(message = "Branch code is required")
    @Size(max = 32)
    @Pattern(regexp = "[A-Za-z0-9-]{1,32}", message = "Branch code must use letters, numbers, or hyphens")
    private String code;

    @Column(nullable = false, length = 120)
    @NotBlank(message = "Branch name is required")
    @Size(min = 2, max = 120)
    private String name;

    @Column(nullable = false, length = 255)
    @NotBlank(message = "Branch address is required")
    @Size(min = 2, max = 255)
    private String address;

    @Column(nullable = true, precision = 10, scale = 6)
    private BigDecimal latitude;

    @Column(nullable = true, precision = 10, scale = 6)
    private BigDecimal longitude;

    @Column(name = "geofence_radius_meters", nullable = false)
    private Integer geofenceRadiusMeters = 150;

    @Column(name = "open_time", nullable = false)
    private LocalTime openTime;

    @Column(name = "close_time", nullable = false)
    private LocalTime closeTime;

    @Column(name = "cutoff_minutes", nullable = false)
    private Integer cutoffMinutes = 15;

    @Column(name = "qr_secret", nullable = false, length = 128)
    private String qrSecret;

    @Column(name = "is_active", nullable = false)
    private Boolean isActive = true;
}
