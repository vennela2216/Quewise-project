package com.queuewise.service.dsa;

import com.queuewise.entity.Token;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 6-Tier Priority + Dynamic Aging + 2:1 Priority-to-Regular Interleaving Scheduler.
 * Guarantees starvation prevention via a hard 45-minute wait boost.
 */
@Component
public class InterleavedAgingScheduler {

    private static final Set<String> DISPATCHABLE_STATUSES = Set.of("READY", "RECOVERY_QUEUED", "WAITING");
    private final Map<String, Integer> consecutivePriorityByService = new ConcurrentHashMap<>();

    public void registerToken(Token token) {
        if (token == null || token.getBranchId() == null || token.getServiceId() == null) return;
        consecutivePriorityByService.putIfAbsent(
                token.getBranchId() + ":" + token.getServiceId(),
                0
        );
    }

    public void rehydrate(List<Token> activeTokens) {
        consecutivePriorityByService.clear();
        activeTokens.stream()
                .filter(token -> token.getCalledAt() != null)
                .filter(token -> "CALLED".equalsIgnoreCase(token.getStatus())
                        || "IN_SERVICE".equalsIgnoreCase(token.getStatus())
                        || "SERVING".equalsIgnoreCase(token.getStatus()))
                .sorted(Comparator.comparing(Token::getCalledAt).thenComparing(Token::getId))
                .forEach(token -> {
                    String key = token.getBranchId() + ":" + token.getServiceId();
                    if ("REGULAR".equalsIgnoreCase(token.getPriorityTier())) {
                        consecutivePriorityByService.put(key, 0);
                    } else {
                        consecutivePriorityByService.merge(key, 1, (current, added) -> Math.min(2, current + added));
                    }
                });
    }

    public static int basePriorityFor(String tier, boolean vipEnabled) {
        if (tier == null) return 10;
        return switch (tier.toUpperCase()) {
            case "EMERGENCY" -> 100;
            case "PWD_DISABLED", "DISABLED" -> 60;
            case "PREGNANT" -> 50;
            case "SENIOR_CITIZEN" -> 40;
            case "VIP" -> vipEnabled ? 30 : 10;
            default -> 10;
        };
    }

    public int computeEffectivePriority(Token token, int agingFactor, boolean vipEnabled) {
        int base = basePriorityFor(token.getPriorityTier(), vipEnabled);
        long waitMins = token.getIssuedAt() != null
                ? Math.max(0, Duration.between(token.getIssuedAt(), LocalDateTime.now()).toMinutes())
                : 0;
        int starvationBoost = waitMins >= 45 ? 50 : 0;
        return base + (int) (waitMins * Math.max(1, agingFactor)) + starvationBoost;
    }

    public Optional<Token> pickNextToken(
            Long branchId,
            Long serviceId,
            List<Token> readyTokens,
            int agingFactor,
            boolean vipEnabled) {

        List<Token> eligible = readyTokens.stream()
                .filter(t -> t.getStatus() != null
                        && DISPATCHABLE_STATUSES.contains(t.getStatus().toUpperCase(java.util.Locale.ROOT)))
                .filter(t -> {
                    if (Boolean.TRUE.equals(t.getIsRoamLocked())
                            && t.getRoamUntil() != null
                            && !t.getRoamUntil().isAfter(LocalDateTime.now())) {
                        t.setIsRoamLocked(false);
                        t.setRoamUntil(null);
                    }
                    return !Boolean.TRUE.equals(t.getIsRoamLocked());
                })
                .toList();

        if (eligible.isEmpty()) return Optional.empty();

        // Always dispatch EMERGENCY first
        Optional<Token> emergency = eligible.stream()
                .filter(t -> "EMERGENCY".equalsIgnoreCase(t.getPriorityTier()))
                .min(Comparator.comparing(Token::getIssuedAt).thenComparing(Token::getId));
        if (emergency.isPresent()) return emergency;

        String key = branchId + ":" + serviceId;
        int streak = consecutivePriorityByService.getOrDefault(key, 0);

        List<Token> regulars = eligible.stream()
                .filter(t -> "REGULAR".equalsIgnoreCase(t.getPriorityTier()))
                .toList();
        // 2:1 interleave guard: after 2 priority tokens, pick oldest/aged REGULAR if present
        if (streak >= 2 && !regulars.isEmpty()) {
            consecutivePriorityByService.put(key, 0);
            return regulars.stream()
                    .max(Comparator.comparingInt((Token t) -> computeEffectivePriority(t, agingFactor, vipEnabled))
                            .thenComparing(Comparator.comparing(Token::getIssuedAt).reversed()));
        }

        Token chosen = eligible.stream()
                .max(Comparator.comparingInt((Token t) -> computeEffectivePriority(t, agingFactor, vipEnabled))
                        .thenComparing(Comparator.comparing(Token::getIssuedAt).reversed()))
                .orElseThrow();

        if (isEffectivePriority(chosen, vipEnabled)) {
            consecutivePriorityByService.put(key, streak + 1);
        } else {
            consecutivePriorityByService.put(key, 0);
        }
        return Optional.of(chosen);
    }

    private boolean isEffectivePriority(Token token, boolean vipEnabled) {
        String tier = token.getPriorityTier();
        if (tier == null || "REGULAR".equalsIgnoreCase(tier)) return false;
        return vipEnabled || !"VIP".equalsIgnoreCase(tier);
    }
}
