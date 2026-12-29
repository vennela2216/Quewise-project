package com.queuewise.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Entity
@Table(name = "tenants")
public class Tenant extends BaseEntity {

    @Column(name = "org_code", nullable = false, unique = true, length = 32)
    @NotBlank(message = "Organization code is required")
    @Size(min = 2, max = 32)
    @Pattern(regexp = "[A-Za-z0-9-]{2,32}", message = "Organization code must use letters, numbers, or hyphens")
    private String orgCode;

    @Column(nullable = false, length = 120)
    @NotBlank(message = "Organization name is required")
    @Size(min = 2, max = 120)
    private String name;

    @Column(name = "industry_type", nullable = false, length = 32)
    private String industryType = "GENERAL";

    @Column(name = "ui_labels_json", nullable = false, length = 1000)
    private String uiLabelsJson = "{}";

    @Column(name = "vip_enabled", nullable = false)
    private Boolean vipEnabled = false;

    @Column(name = "max_active_tokens", nullable = false)
    private Integer maxActiveTokens = 1;

    @Column(name = "no_show_grace_seconds", nullable = false)
    private Integer noShowGraceSeconds = 90;

    @Column(name = "priority_grace_seconds", nullable = false)
    private Integer priorityGraceSeconds = 180;

    @Column(name = "auto_dispatch_seconds", nullable = false)
    private Integer autoDispatchSeconds = 15;

    @Column(name = "aging_factor", nullable = false)
    private Integer agingFactor = 1;
}
