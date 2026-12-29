package com.queuewise.service;

import com.queuewise.entity.Branch;
import com.queuewise.repository.BranchRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.HexFormat;

/**
 * Generates and verifies HMAC-SHA256 5-minute rotating lobby QR tokens.
 * Accepts current 5-min bucket and previous bucket for clock-skew tolerance.
 */
@Service
@RequiredArgsConstructor
public class RotatingQrService {

    private final BranchRepository branchRepository;

    private String hmac(String secret, String data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            byte[] raw = mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(raw).substring(0, 12).toUpperCase();
        } catch (Exception e) {
            throw new IllegalStateException("Unable to generate lobby QR signature", e);
        }
    }

    public String generateBranchQrToken(Long branchId) {
        Branch branch = branchRepository.findById(branchId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Branch not found: " + branchId));
        long bucket = Instant.now().getEpochSecond() / 300;
        String sig = hmac(branch.getQrSecret(), branch.getCode() + ":" + bucket);
        return branch.getCode() + "-" + bucket + "-" + sig;
    }

    public boolean isQrValid(Branch branch, String qrToken) {
        if (qrToken == null || qrToken.isBlank()) return false;
        long currentBucket = Instant.now().getEpochSecond() / 300;
        String cur = branch.getCode() + "-" + currentBucket + "-" + hmac(branch.getQrSecret(), branch.getCode() + ":" + currentBucket);
        String prev = branch.getCode() + "-" + (currentBucket - 1) + "-" + hmac(branch.getQrSecret(), branch.getCode() + ":" + (currentBucket - 1));
        return qrToken.trim().equalsIgnoreCase(cur) || qrToken.trim().equalsIgnoreCase(prev);
    }

    public double haversineMeters(double lat1, double lon1, double lat2, double lon2) {
        final double R = 6371000.0;
        double dLat = Math.toRadians(lat2 - lat1);
        double dLon = Math.toRadians(lon2 - lon1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
                * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }
}
