package com.queuewise.config;

import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
@RequiredArgsConstructor
public class CorsConfig implements WebMvcConfigurer {

    private final TenantHeaderInterceptor tenantHeaderInterceptor;

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/**")
                .allowedOriginPatterns("*")
                .allowedMethods("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS")
                .allowedHeaders("*");
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(tenantHeaderInterceptor)
                .addPathPatterns("/api/**", "/service/**", "/serviceedge/**", "/counter/**",
                        "/tokenreadiness/**", "/tokens/**", "/token-events/**",
                        "/service-sequences/**", "/wait-predictions/**",
                        "/customer/**", "/notification/**", "/feedback/**", "/analytics/**")
                .excludePathPatterns(
                        "/api/tenants/register",
                        "/api/tenants",
                        "/api/auth/register-org",
                        "/api/v2/auth/register-org",
                        "/api/auth/login",
                        "/api/auth/forgot-password",
                        "/api/auth/reset-password",
                        "/api/public/**");
    }
}
