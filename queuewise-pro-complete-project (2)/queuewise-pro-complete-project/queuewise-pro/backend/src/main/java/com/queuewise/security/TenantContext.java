package com.queuewise.security;

/**
 * Lightweight ThreadLocal tenant holder.
 * Populated by TenantHeaderInterceptor now; can be swapped to JwtAuthenticationFilter later
 * with zero changes to services or repositories.
 */
public final class TenantContext {
    private static final ThreadLocal<Long> CURRENT_TENANT = new ThreadLocal<>();

    private TenantContext() {}

    public static void setTenantId(Long tenantId) {
        CURRENT_TENANT.set(tenantId);
    }

    public static Long getTenantId() {
        Long id = CURRENT_TENANT.get();
        return id != null ? id : 1L;
    }

    public static void clear() {
        CURRENT_TENANT.remove();
    }
}
