package com.queuewise.controller;

import com.queuewise.entity.PasswordResetToken;
import com.queuewise.entity.User;
import com.queuewise.service.AuthService;
import lombok.RequiredArgsConstructor;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.web.bind.annotation.*;
import org.springframework.validation.annotation.Validated;

import java.util.List;
import java.util.Map;

/**
 * DEVELOPER 1 - Auth Endpoints (/api/auth/*)
 * FRONTEND LINK: Used by frontend/src/features/dev1-auth-admin/api/authApi.js
 * NOTE: No JWT / Spring Security here. Login returns the User JSON object directly.
 */
@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
@Validated
public class AuthController {

    private final AuthService authService;

    @PostMapping("/register")
    public User register(@Valid @RequestBody User user) {
        return authService.registerUser(user);
    }

    @PostMapping("/login")
    public User login(
            @RequestParam @NotBlank @Email String email,
            @RequestParam @NotBlank String password) {
        return authService.login(email, password);
    }

    @GetMapping("/tenants/{tenantId}/users")
    public List<User> getUsersByTenant(@PathVariable Long tenantId) {
        return authService.getUsersByTenant(tenantId);
    }

    @PostMapping("/forgot-password")
    public PasswordResetToken forgotPassword(@RequestParam @NotBlank @Email String email) {
        return authService.createPasswordResetToken(email);
    }

    @PostMapping("/reset-password")
    public Map<String, String> resetPassword(
            @RequestParam @NotBlank String token,
            @RequestParam @NotBlank @Size(min = 6, max = 255) String newPassword) {
        return Map.of("message", authService.resetPassword(token, newPassword));
    }
}
