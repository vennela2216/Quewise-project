package com.queuewise.entity;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.queuewise.common.enums.Role;
import jakarta.persistence.*;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Entity
@Table(name = "users")
public class User extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "tenant_id", nullable = false)
    @JsonIgnore
    private Tenant tenant;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "branch_id")
    @JsonIgnore
    private Branch branch;

    @Transient
    @NotNull(message = "tenantId is required")
    @Positive(message = "tenantId must be positive")
    private Long tenantId;

    @Transient
    @Positive(message = "branchId must be positive")
    private Long branchId;

    @Transient
    private String orgCode;

    public Long getTenantId() {
        return tenantId != null ? tenantId : (tenant != null ? tenant.getId() : null);
    }

    public Long getBranchId() {
        return branchId != null ? branchId : (branch != null ? branch.getId() : null);
    }

    @Column(name = "full_name", nullable = false, length = 100)
    @NotBlank(message = "Full name is required")
    @Size(min = 2, max = 100)
    private String fullName;

    @Column(nullable = false, unique = true, length = 150)
    @NotBlank(message = "Email is required")
    @Email(message = "Enter a valid email address")
    @Size(max = 150)
    private String email;

    @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
    @Column(name = "password_hash", nullable = false, length = 255)
    @NotBlank(message = "Password is required")
    @Size(min = 6, max = 255)
    private String passwordHash;

    @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
    @Column(name = "staff_pin", length = 10)
    @Pattern(regexp = "[0-9]{4}", message = "Staff PIN must be exactly 4 digits")
    private String staffPin;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 24)
    private Role role;

    @Column(name = "is_active", nullable = false)
    private Boolean isActive = true;
}
