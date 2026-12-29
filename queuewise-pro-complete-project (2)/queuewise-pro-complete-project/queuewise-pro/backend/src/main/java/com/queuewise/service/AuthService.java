package com.queuewise.service;

import com.queuewise.common.enums.Role;
import com.queuewise.entity.Branch;
import com.queuewise.entity.PasswordResetToken;
import com.queuewise.entity.Tenant;
import com.queuewise.entity.User;
import com.queuewise.repository.BranchRepository;
import com.queuewise.repository.CounterRepository;
import com.queuewise.repository.PasswordResetTokenRepository;
import com.queuewise.repository.TenantRepository;
import com.queuewise.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

/**
 * DEVELOPER 1 - Auth & User Service (No Spring Security / No JWT / No BCrypt)
 * LINKING NOTE:
 *  - Dev 2 counters.assigned_staff_id links to users.id created here.
 *  - Dev 3 token_events.actor_user_id links to users.id.
 *  - Seeded users in schema.sql store '$2a$...' hashes; password 'Pass@123' works for them.
 *  - Newly registered users store plain-text passwordHash for this non-security course project.
 */
@Service
@RequiredArgsConstructor
public class AuthService {

    private final UserRepository userRepository;
    private final TenantRepository tenantRepository;
    private final BranchRepository branchRepository;
    private final CounterRepository counterRepository;
    private final PasswordResetTokenRepository resetTokenRepository;

    @Transactional
    public User registerUser(User user) {
        if (user.getTenantId() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "tenantId is required");
        }
        if (user.getEmail() == null || user.getEmail().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "email is required");
        }
        if (user.getFullName() == null || user.getFullName().trim().length() < 2 || user.getFullName().trim().length() > 100) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "fullName must be between 2 and 100 characters");
        }
        if (!user.getEmail().trim().matches("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$") || user.getEmail().trim().length() > 150) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter a valid email address");
        }
        if (user.getPasswordHash() == null || user.getPasswordHash().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "passwordHash is required");
        }
        if (user.getPasswordHash().length() < 6 || user.getPasswordHash().length() > 255) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Password must be between 6 and 255 characters");
        }
        String normalizedEmail = user.getEmail().trim().toLowerCase();
        if (userRepository.findByEmail(normalizedEmail).isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Email already registered: " + normalizedEmail);
        }
        Tenant tenant = tenantRepository.findById(user.getTenantId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Tenant not found: " + user.getTenantId()));
        user.setEmail(normalizedEmail);
        user.setTenant(tenant);
        user.setOrgCode(tenant.getOrgCode());
        if (user.getRole() == null) user.setRole(Role.STAFF);
        if (user.getRole() == Role.STAFF && user.getBranchId() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "branchId is required for staff accounts");
        }
        if (user.getBranchId() != null) {
            Branch branch = branchRepository.findById(user.getBranchId())
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Branch not found: " + user.getBranchId()));
            user.setBranch(branch);
        }
        if (user.getStaffPin() == null) user.setStaffPin("0000");
        if (!user.getStaffPin().matches("[0-9]{4}")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "staffPin must be exactly 4 digits");
        }
        if (user.getIsActive() == null) user.setIsActive(true);
        User savedUser = userRepository.save(user);
        savedUser.setOrgCode(tenant.getOrgCode());
        return savedUser;
    }

    @Transactional(readOnly = true)
    public User login(String email, String password) {
        String normalizedEmail = email == null ? "" : email.trim().toLowerCase();
        if (!normalizedEmail.matches("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$") || password == null || password.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter a valid email and password");
        }
        User user = userRepository.findByEmail(normalizedEmail)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid email or password"));
        boolean isSeedPassword = user.getPasswordHash().startsWith("$2a$") && "Pass@123".equals(password);
        if (!isSeedPassword && !user.getPasswordHash().equals(password)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid email or password");
        }
        user.setOrgCode(user.getTenant().getOrgCode());
        return user;
    }

    public List<User> getUsersByTenant(Long tenantId) {
        return userRepository.findByTenant_Id(tenantId);
    }

    @Transactional
    public void deleteStaff(Long tenantId, Long staffId) {
        User staff = userRepository.findById(staffId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Staff member not found"));
        if (!tenantId.equals(staff.getTenantId()) || staff.getRole() != Role.STAFF) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Staff member not found");
        }
        List<com.queuewise.entity.Counter> assignedCounters =
                counterRepository.findByTenantIdAndAssignedStaffId(tenantId, staffId);
        assignedCounters.forEach(counter -> counter.setAssignedStaffId(null));
        counterRepository.saveAll(assignedCounters);
        counterRepository.flush();
        userRepository.delete(staff);
    }

    public PasswordResetToken createPasswordResetToken(String email) {
        String normalizedEmail = email == null ? "" : email.trim().toLowerCase();
        User user = userRepository.findByEmail(normalizedEmail)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found with email: " + normalizedEmail));
        PasswordResetToken resetToken = new PasswordResetToken();
        resetToken.setTenant(user.getTenant());
        resetToken.setUser(user);
        resetToken.setResetToken(UUID.randomUUID().toString());
        resetToken.setExpiresAt(LocalDateTime.now().plusMinutes(30));
        resetToken.setIsUsed(false);
        return resetTokenRepository.save(resetToken);
    }

    public String resetPassword(String token, String newPassword) {
        if (newPassword == null || newPassword.isBlank() || newPassword.length() < 6 || newPassword.length() > 255) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Password must be between 6 and 255 characters");
        }
        PasswordResetToken resetToken = resetTokenRepository.findByResetToken(token)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid reset token"));
        if (Boolean.TRUE.equals(resetToken.getIsUsed()) || resetToken.getExpiresAt().isBefore(LocalDateTime.now())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Reset token expired or already used");
        }
        User user = resetToken.getUser();
        user.setPasswordHash(newPassword);
        userRepository.save(user);

        resetToken.setIsUsed(true);
        resetTokenRepository.save(resetToken);
        return "Password updated successfully";
    }
}
