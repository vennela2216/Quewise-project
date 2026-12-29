package com.queuewise.controller;

import com.queuewise.entity.Customer;
import com.queuewise.entity.Token;
import com.queuewise.repository.CustomerRepository;
import com.queuewise.repository.TokenRepository;
import com.queuewise.service.CustomerService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * DEVELOPER 4 - Customer CRUD (/customer/*)
 * LINKING NOTE: customer.id is required by Dev 3 when booking a token (/api/public/tokens/book).
 * FRONTEND LINK: Used by dev4-analytics-feedback/api/customerApi.js
 */
@RestController
@RequestMapping("/customer")
public class CustomerController {

    @Autowired
    private CustomerService customerService;

    @Autowired
    private CustomerRepository customerRepository;

    @Autowired
    private TokenRepository tokenRepository;

    @PostMapping("/insert")
    public Customer insert(@RequestBody Customer customer) {
        return customerService.insert(customer);
    }

    @PostMapping("/insertmany")
    public List<Customer> insertMany(@RequestBody List<Customer> customers) {
        return customerService.insertMany(customers);
    }

    @GetMapping("/fetch")
    public List<Customer> fetch() {
        return customerService.fetch();
    }

    @GetMapping("/fetchbyid/{id}")
    public Optional<Customer> fetchById(@PathVariable Long id) {
        return customerService.fetchById(id);
    }

    @PutMapping("/update/{id}")
    public Customer update(@PathVariable Long id, @RequestBody Customer customer) {
        return customerService.update(id, customer);
    }

    @PutMapping("/profile/email")
    public Map<String, Object> updateVerifiedCustomerEmail(
            @RequestParam Long tenantId,
            @RequestParam Long customerId,
            @RequestParam Long tokenId,
            @RequestHeader("X-Tenant-Id") Long headerTenantId,
            @RequestHeader("X-Token-Recovery-Pin") String recoveryPin,
            @RequestBody Map<String, String> request) {
        if (!tenantId.equals(headerTenantId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Tenant header does not match the customer profile");
        }
        Token proofToken = tokenRepository.findByTenantIdAndId(tenantId, tokenId)
                .filter(token -> customerId.equals(token.getCustomerId()))
                .filter(token -> !"WALK_IN".equalsIgnoreCase(token.getSource())
                        && !"OFFLINE_SYNC".equalsIgnoreCase(token.getSource()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Customer profile not found"));
        if (recoveryPin == null || !recoveryPin.matches("[0-9]{4}")
                || proofToken.getRecoveryPin() == null
                || !MessageDigest.isEqual(
                        proofToken.getRecoveryPin().getBytes(StandardCharsets.UTF_8),
                        recoveryPin.getBytes(StandardCharsets.UTF_8))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Recovery PIN does not match this token");
        }

        String email = request.get("email") == null ? "" : request.get("email").trim();
        if (!email.matches("(?i)^[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}$") || email.length() > 150) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter a valid email address");
        }
        Customer customer = customerRepository.findById(customerId)
                .filter(item -> tenantId.equals(item.getTenantId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Customer profile not found"));
        customer.setEmail(email);
        Customer saved = customerRepository.save(customer);

        Map<String, Object> profile = new LinkedHashMap<>();
        profile.put("customerId", saved.getId());
        profile.put("fullName", saved.getFullName());
        profile.put("phone", saved.getPhone());
        profile.put("email", saved.getEmail());
        return profile;
    }

    @DeleteMapping("/delete/{id}")
    public String delete(@PathVariable Long id) {
        customerService.delete(id);
        return "Customer deleted successfully";
    }
}
