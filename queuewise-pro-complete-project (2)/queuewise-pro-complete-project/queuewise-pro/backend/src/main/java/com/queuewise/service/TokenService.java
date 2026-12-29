package com.queuewise.service;

import com.queuewise.entity.Token;
import com.queuewise.entity.Customer;
import com.queuewise.entity.TokenEvent;
import com.queuewise.entity.Branch;
import com.queuewise.entity.ServiceEntity;
import com.queuewise.entity.Tenant;
import com.queuewise.entity.Counter;
import com.queuewise.common.exception.ActiveTokenAlreadyExistsException;
import com.queuewise.repository.BranchRepository;
import com.queuewise.repository.CounterRepository;
import com.queuewise.repository.CustomerRepository;
import com.queuewise.repository.ServiceRepository;
import com.queuewise.repository.TenantRepository;
import com.queuewise.repository.TokenEventRepository;
import com.queuewise.repository.TokenRepository;
import com.queuewise.repository.UserRepository;
import com.queuewise.service.dsa.InterleavedAgingScheduler;
import com.queuewise.service.dsa.CounterRingManager;
import com.queuewise.entity.WaitPrediction;
import com.queuewise.websocket.QueueWebSocketPublisher;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.web.server.ResponseStatusException;

import java.security.SecureRandom;
import java.security.MessageDigest;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * DEVELOPER 3 - Core Token Queue Engine
 * LINKING NOTE:
 *  - Uses tenantId & branchId from Dev 1, serviceId & counterId from Dev 2, customerId from Dev 4.
 *  - When calling checkInToken(), Dev 3 can also validate rotating QR codes using Dev 1's BranchService.validateBranchAndQr().
 */
@Service
public class TokenService {

    private static final Set<String> ACTIVE_COUNTER_STATUSES = Set.of(
            "CALLED", "SERVING", "IN_SERVICE"
    );

    private static final Set<String> ONLINE_BOOKING_SOURCES = Set.of("ONLINE", "APPOINTMENT");

    private static final Set<String> DISPATCHABLE_WAITING_STATUSES = Set.of(
            "READY", "RECOVERY_QUEUED"
    );

    private static final List<String> ACTIVE_PUBLIC_BOOKING_STATUSES = List.of(
            "BOOKED", "READY", "HOLD_DOCS", "CALLED", "SERVING", "IN_SERVICE"
    );

    private static final Set<String> PREVIOUS_DAY_ACTIVE_STATUSES = Set.of(
            "BOOKED", "READY", "HOLD_DOCS", "CALLED", "SERVING", "IN_SERVICE",
            "NO_SHOW_GRACE", "RECOVERY_QUEUED"
    );

    private static final Set<String> RESET_ACTIVE_STATUSES = Set.of(
            "BOOKED", "READY", "HOLD_DOCS", "CALLED", "SERVING", "IN_SERVICE",
            "NO_SHOW_GRACE", "RECOVERY_QUEUED"
    );

    @Autowired
    private TokenRepository tokenRepository;

    @Autowired
    private CustomerRepository customerRepository;

    @Autowired
    private TokenEventRepository tokenEventRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private ServiceSequenceService serviceSequenceService;

    @Autowired
    private TokenReadinessCheckService tokenReadinessCheckService;

    @Autowired
    private BranchRepository branchRepository;

    @Autowired
    private ServiceRepository serviceRepository;

    @Autowired
    private TenantRepository tenantRepository;

    @Autowired
    private CounterRepository counterRepository;

    @Autowired
    private ObjectProvider<InterleavedAgingScheduler> agingSchedulerProvider;

    @Autowired
    private ObjectProvider<CounterRingManager> counterRingManagerProvider;

    @Autowired
    private ObjectProvider<AutoDispatchBufferService> autoDispatchBufferServiceProvider;

    @Autowired
    private NotificationService notificationService;

    @Autowired
    private WaitPredictionService waitPredictionService;

    @Autowired
    private QueueWebSocketPublisher queueWebSocketPublisher;

    private final SecureRandom random = new SecureRandom();

    public Token insert(Token token) {
        return tokenRepository.save(token);
    }

    public List<Token> insertmany(List<Token> tokens) {
        return tokenRepository.saveAll(tokens);
    }

    public List<Token> fetch() {
        return tokenRepository.findAll();
    }

    public Token fetchbyid(Long id) {
        return tokenRepository.findById(id).orElse(null);
    }

    public Token update(Long id, Token t) {
        Token token = tokenRepository.findById(id).orElse(null);
        if (token != null) {
            if (t.getTenantId() != null) token.setTenantId(t.getTenantId());
            if (t.getBranchId() != null) token.setBranchId(t.getBranchId());
            if (t.getServiceId() != null) token.setServiceId(t.getServiceId());
            if (t.getCustomerId() != null) token.setCustomerId(t.getCustomerId());
            if (t.getCounterId() != null) token.setCounterId(t.getCounterId());
            if (t.getTokenNumber() != null) token.setTokenNumber(t.getTokenNumber());
            if (t.getRecoveryPin() != null) token.setRecoveryPin(t.getRecoveryPin());
            if (t.getSource() != null) token.setSource(t.getSource());
            if (t.getClientSyncId() != null) token.setClientSyncId(t.getClientSyncId());
            if (t.getStatus() != null) token.setStatus(t.getStatus());
            if (t.getPriorityTier() != null) token.setPriorityTier(t.getPriorityTier());
            if (t.getPriorityVerified() != null) token.setPriorityVerified(t.getPriorityVerified());
            if (t.getEffectivePriorityScore() != null) token.setEffectivePriorityScore(t.getEffectivePriorityScore());
            if (t.getIsRoamLocked() != null) token.setIsRoamLocked(t.getIsRoamLocked());
            if (t.getRoamUntil() != null) token.setRoamUntil(t.getRoamUntil());
            if (t.getSnoozeCount() != null) token.setSnoozeCount(t.getSnoozeCount());
            if (t.getRecoveryCount() != null) token.setRecoveryCount(t.getRecoveryCount());
            if (t.getArrivedAt() != null) token.setArrivedAt(t.getArrivedAt());
            if (t.getCalledAt() != null) token.setCalledAt(t.getCalledAt());
            if (t.getServiceStartedAt() != null) token.setServiceStartedAt(t.getServiceStartedAt());
            if (t.getCompletedAt() != null) token.setCompletedAt(t.getCompletedAt());
            if (t.getGraceExpiresAt() != null) token.setGraceExpiresAt(t.getGraceExpiresAt());
            return tokenRepository.save(token);
        }
        return null;
    }

    public String deletebyid(Long id) {
        if (tokenRepository.existsById(id)) {
            tokenRepository.deleteById(id);
            return "deleted successfully";
        }
        return "id not found";
    }

    @Transactional
    public Token issueToken(
            Long tenantId,
            Long branchId,
            Long serviceId,
            Long customerId,
            String serviceCode,
            String source) {
        return issueToken(tenantId, branchId, serviceId, customerId, serviceCode, source, "REGULAR");
    }

    @Transactional
    public Token issueToken(
            Long tenantId,
            Long branchId,
            Long serviceId,
            Long customerId,
            String serviceCode,
            String source,
            String priorityTier) {
        return issueToken(tenantId, branchId, serviceId, customerId, serviceCode, source, priorityTier, null);
    }

    @Transactional
    public Token issueToken(
            Long tenantId,
            Long branchId,
            Long serviceId,
            Long customerId,
            String serviceCode,
            String source,
            String priorityTier,
            LocalDate bookingDate) {
        if (!"ONLINE".equals(source)
                && !"APPOINTMENT".equals(source)
                && !"WALK_IN".equals(source)
                && !"OFFLINE_SYNC".equals(source)) {
            throw new IllegalArgumentException("Invalid token source");
        }

        Long resolvedBranchId = branchId;
        if (serviceId != null) {
            ServiceEntity selectedService = serviceRepository.findById(serviceId)
                    .filter(item -> tenantId.equals(item.getTenantId())
                            && !Boolean.FALSE.equals(item.getIsActive()))
                    .orElseThrow(() -> new ResponseStatusException(
                            HttpStatus.NOT_FOUND,
                            "Active service not found for this branch"
                    ));
            if (selectedService.getBranchId() != null) {
                resolvedBranchId = selectedService.getBranchId();
            }
        }

        Branch branch = branchRepository.findById(resolvedBranchId)
                .filter(item -> tenantId.equals(item.getTenantId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Branch not found"));
        if (Boolean.FALSE.equals(branch.getIsActive())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Branch is not accepting bookings");
        }

        ServiceEntity service = resolveService(tenantId, resolvedBranchId, serviceId, serviceCode);
        Long resolvedTenantId = service.getTenantId();
        Long resolvedServiceId = service.getId();
        String resolvedServiceCode = service.getServiceCode().trim();

        ZoneId zoneId = ZoneId.systemDefault();
        LocalDateTime now = LocalDateTime.now(zoneId);
        LocalDate today = now.toLocalDate();
        boolean onlineBooking = "ONLINE".equals(source) || "APPOINTMENT".equals(source);
        LocalDate queueDate = onlineBooking && bookingDate != null ? bookingDate : today;
        if (onlineBooking && !queueDate.equals(today) && !queueDate.equals(today.plusDays(1))) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Online booking is allowed for Today or Tomorrow (1 day prior) only."
            );
        }
        if (onlineBooking && queueDate.equals(today) && !Boolean.TRUE.equals(service.getOpenAllTime())) {
            LocalTime bookingOpen = service.getOnlineBookingOpenTime() == null
                    ? branch.getOpenTime() : service.getOnlineBookingOpenTime();
            LocalTime bookingClose = service.getOnlineBookingCloseTime() == null
                    ? branch.getCloseTime() : service.getOnlineBookingCloseTime();
            LocalTime currentTime = now.toLocalTime();
            if (bookingOpen != null && bookingClose != null
                    && (currentTime.isBefore(bookingOpen) || !currentTime.isBefore(bookingClose))) {
                throw new ResponseStatusException(
                        HttpStatus.CONFLICT,
                        "Online booking is open between " + bookingOpen + " and " + bookingClose
                );
            }
        }
        if ("WALK_IN".equals(source) && !Boolean.TRUE.equals(service.getOpenAllTime())) {
            LocalTime serviceOpen = service.getServiceOpenTime() == null
                    ? branch.getOpenTime() : service.getServiceOpenTime();
            LocalTime serviceClose = service.getServiceCloseTime() == null
                    ? branch.getCloseTime() : service.getServiceCloseTime();
            LocalTime currentTime = now.toLocalTime();
            if (serviceOpen != null && serviceClose != null
                    && (currentTime.isBefore(serviceOpen) || !currentTime.isBefore(serviceClose))) {
                throw new ResponseStatusException(
                        HttpStatus.CONFLICT,
                        "Walk-in service is open between " + serviceOpen + " and " + serviceClose
                );
            }
        }

        Tenant tenant = tenantRepository.findById(resolvedTenantId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Tenant not found"));
        String normalizedPriority = priorityTier == null ? "REGULAR" : priorityTier.trim().toUpperCase(java.util.Locale.ROOT);
        if (!Set.of("REGULAR", "VIP", "SENIOR_CITIZEN", "PREGNANT", "DISABLED").contains(normalizedPriority)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported priority assistance category");
        }
        if ("VIP".equals(normalizedPriority) && !Boolean.TRUE.equals(tenant.getVipEnabled())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "VIP priority is not enabled for this organization");
        }

        LocalDateTime dayStart = queueDate.atStartOfDay();
        LocalDateTime dayEnd = dayStart.plusDays(1);
        ensureOnlineBookingAllowed(source, resolvedTenantId, customerId, resolvedServiceId, now, queueDate);

        long issuedToday = tokenRepository.countByTenantIdAndBranchIdAndServiceIdAndStatusNotAndCapacityResetAtIsNullAndIssuedAtGreaterThanEqualAndIssuedAtLessThan(
                resolvedTenantId, resolvedBranchId, resolvedServiceId, "CANCELLED", dayStart, dayEnd
        );
        int dailyCapacity = service.getDailyCapacity() == null ? 500 : service.getDailyCapacity();
        if (issuedToday >= dailyCapacity) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Daily service capacity has been reached");
        }
        if (!"WALK_IN".equals(source) && !"OFFLINE_SYNC".equals(source)) {
            int walkInReserve = service.getWalkinReservePct() == null ? 20 : service.getWalkinReservePct();
            long onlineLimit = dailyCapacity - (long) Math.ceil(dailyCapacity * walkInReserve / 100.0);
            long onlineIssuedToday = tokenRepository.countByTenantIdAndBranchIdAndServiceIdAndSourceInAndStatusNotAndCapacityResetAtIsNullAndIssuedAtGreaterThanEqualAndIssuedAtLessThan(
                    resolvedTenantId, resolvedBranchId, resolvedServiceId, List.of("ONLINE", "APPOINTMENT"), "CANCELLED", dayStart, dayEnd
            );
            if (onlineIssuedToday >= onlineLimit) {
                throw new ResponseStatusException(
                        HttpStatus.TOO_MANY_REQUESTS,
                        "Remaining daily capacity is reserved for walk-in bookings"
                );
            }
        }

        String tokenNumber = serviceSequenceService.generateTokenNumber(
                resolvedTenantId,
                resolvedBranchId,
                resolvedServiceId,
                resolvedServiceCode,
                queueDate,
                source
        );
        String recoveryPin = String.format("%04d", random.nextInt(10000));

        Token token = new Token();
        token.setTenantId(service.getTenantId());
        token.setBranchId(service.getBranchId());
        token.setServiceId(service.getId());
        token.setCustomerId(customerId);
        token.setCustomerEmail(customerRepository.findById(customerId)
                .filter(customer -> resolvedTenantId.equals(customer.getTenantId()))
                .map(com.queuewise.entity.Customer::getEmail)
                .orElse(null));
        token.setTokenNumber(tokenNumber);
        token.setRecoveryPin(recoveryPin);
        token.setSource(source);
        token.setPriorityTier(normalizedPriority);
        token.setPriorityVerified("VIP".equals(normalizedPriority));
        token.setEffectivePriorityScore(
                InterleavedAgingScheduler.basePriorityFor(
                        normalizedPriority,
                        Boolean.TRUE.equals(tenant.getVipEnabled())
                )
        );
        token.setIsRoamLocked(false);
        token.setSnoozeCount(0);
        token.setRecoveryCount(0);
        LocalDateTime issuedAt = now;
        if (onlineBooking && queueDate.isAfter(today)) {
            LocalTime serviceOpen = service.getServiceOpenTime() != null
                    ? service.getServiceOpenTime()
                    : branch.getOpenTime() != null ? branch.getOpenTime() : LocalTime.of(9, 0);
            issuedAt = LocalDateTime.of(queueDate, serviceOpen);
        }
        token.setIssuedAt(issuedAt);

        if ("WALK_IN".equals(source) || "OFFLINE_SYNC".equals(source)) {
            token.setTenantId(service.getTenantId());
            token.setBranchId(service.getBranchId());
            token.setServiceId(service.getId());
            token.setStatus("READY");
            token.setDocsVerified(true);
            token.setIsRoamLocked(false);
            token.setArrivedAt(now);
        } else {
            token.setStatus("BOOKED");
        }

        Token savedToken = tokenRepository.save(token);
        if ("WALK_IN".equals(source) || "OFFLINE_SYNC".equals(source)) {
            InterleavedAgingScheduler agingScheduler = agingSchedulerProvider.getIfAvailable();
            if (agingScheduler != null) {
                agingScheduler.registerToken(savedToken);
            }
        }
        logTokenEvent(savedToken, "TOKEN_ISSUED", null, savedToken.getStatus());
        notificationService.publishTokenNotification(
                savedToken,
                "TOKEN_BOOKED",
                "Token booked",
                "Token " + savedToken.getTokenNumber() + " is booked. Keep your recovery PIN ready."
        );
        queueWebSocketPublisher.publishBranchUpdate(resolvedTenantId, resolvedBranchId, "TOKEN_BOOKED", savedToken);
        notificationService.notifyApproachingQueue(resolvedTenantId, resolvedBranchId);
        waitPredictionService.recalculateAllActivePredictions(resolvedTenantId, resolvedBranchId, resolvedServiceId);
        WaitPrediction bookingPrediction = waitPredictionService.calculateWaitTime(resolvedTenantId, savedToken.getId());
        String etaWindow = bookingPrediction == null
                ? "Available in your live ticket console"
                : bookingPrediction.getWindowStartMinutes() + "–"
                        + bookingPrediction.getWindowEndMinutes() + " minutes after opening";
        notificationService.publishTokenEmail(
                savedToken,
                "TOKEN_BOOKED",
                "Your QueueWise token is booked",
                "Token No: " + savedToken.getTokenNumber()
                        + "\nVisit Date: " + savedToken.getIssuedAt().toLocalDate()
                        + "\nETA Window: " + etaWindow
                        + "\n4-Digit Recovery PIN: " + savedToken.getRecoveryPin()
        );
        return savedToken;
    }

    private ServiceEntity resolveService(Long tenantId, Long branchId, Long serviceId, String serviceCode) {
        ServiceEntity service;
        if (serviceId != null) {
            service = serviceRepository.findById(serviceId)
                    .filter(item -> tenantId.equals(item.getTenantId())
                            && branchId.equals(item.getBranchId())
                            && !Boolean.FALSE.equals(item.getIsActive()))
                    .orElseThrow(() -> new ResponseStatusException(
                            HttpStatus.NOT_FOUND,
                            "Active service not found for this branch"
                    ));
        } else {
            String requestedCode = serviceCode == null ? "" : serviceCode.trim();
            if (requestedCode.isBlank()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "serviceId or serviceCode is required");
            }
            service = serviceRepository.findByTenantIdAndBranchId(tenantId, branchId).stream()
                    .filter(item -> !Boolean.FALSE.equals(item.getIsActive()))
                    .filter(item -> item.getServiceCode() != null
                            && item.getServiceCode().trim().equalsIgnoreCase(requestedCode))
                    .findFirst()
                    .orElseThrow(() -> new ResponseStatusException(
                            HttpStatus.NOT_FOUND,
                            "Active service not found for this branch"
                    ));
        }

        String requestedCode = serviceCode == null ? "" : serviceCode.trim();
        if (!requestedCode.isBlank()
                && !requestedCode.equalsIgnoreCase(service.getServiceCode().trim())) {
            throw new IllegalArgumentException("Invalid service code");
        }
        return service;
    }

    private ServiceEntity resolveDispatchService(Long branchId, Long serviceId) {
        ServiceEntity service = serviceRepository.findById(serviceId)
                .filter(item -> !Boolean.FALSE.equals(item.getIsActive()))
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Active service not found for this tenant"
                ));
        if (service.getBranchId() != null && !Objects.equals(service.getBranchId(), branchId)) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Service does not belong to the selected branch"
            );
        }
        return service;
    }

    public List<Token> findCallableTokens(Long tenantId, Long branchId, Long serviceId) {
        if (tenantId == null || branchId == null || serviceId == null) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Tenant, branch, and service are required to find callable tokens"
            );
        }

        LocalDate today = LocalDate.now(ZoneId.systemDefault());
        Set<String> callableStatuses = Set.of("READY", "RECOVERY_QUEUED", "WAITING");
        List<Token> tenantTokens = tokenRepository.findAll().stream()
                .filter(token -> Objects.equals(token.getTenantId(), tenantId))
                .filter(token -> token.getIssuedAt() != null
                        && token.getIssuedAt().toLocalDate().equals(today))
                .toList();
        List<Token> callable = tenantTokens.stream()
                .filter(token -> token.getStatus() != null
                        && callableStatuses.contains(token.getStatus().toUpperCase(Locale.ROOT)))
                .filter(token -> !Boolean.TRUE.equals(token.getIsRoamLocked()))
                .filter(token -> !Boolean.FALSE.equals(token.getDocsVerified()))
                .toList();

        List<Token> matches = callable.stream()
                .filter(token -> Objects.equals(token.getBranchId(), branchId)
                        && Objects.equals(token.getServiceId(), serviceId))
                .collect(java.util.stream.Collectors.toCollection(ArrayList::new));
        matches.sort(Comparator
                .comparingInt((Token token) -> token.getEffectivePriorityScore() == null
                        ? 0 : token.getEffectivePriorityScore())
                .reversed()
                .thenComparing(Token::getIssuedAt)
                .thenComparing(Token::getId));

        ServiceEntity targetService = serviceRepository.findById(serviceId)
                .filter(service -> Objects.equals(service.getTenantId(), tenantId))
                .orElse(null);
        Map<Long, ServiceEntity> tenantServices = new java.util.HashMap<>();
        if (targetService != null && targetService.getServiceCode() != null) {
            serviceRepository.findAll().stream()
                    .filter(service -> Objects.equals(service.getTenantId(), tenantId))
                    .filter(service -> service.getServiceCode() != null)
                    .forEach(service -> tenantServices.put(service.getId(), service));
            String targetCode = targetService.getServiceCode().trim();
            if (matches.isEmpty()) {
                matches = callable.stream()
                        .filter(token -> Objects.equals(token.getBranchId(), branchId))
                        .filter(token -> serviceCodeMatches(token, tenantServices, targetCode))
                        .collect(java.util.stream.Collectors.toCollection(ArrayList::new));
            }
            if (matches.isEmpty()) {
                matches = callable.stream()
                        .filter(token -> serviceCodeMatches(token, tenantServices, targetCode))
                        .collect(java.util.stream.Collectors.toCollection(ArrayList::new));
            }
        }

        if (matches.isEmpty()) {
            List<Token> bookedTokens = tenantTokens.stream()
                    .filter(token -> "BOOKED".equalsIgnoreCase(token.getStatus()))
                    .filter(token -> Objects.equals(token.getServiceId(), serviceId)
                            || (targetService != null
                            && targetService.getServiceCode() != null
                            && serviceCodeMatches(token, tenantServices, targetService.getServiceCode().trim())))
                    .sorted(Comparator.comparing(Token::getIssuedAt).thenComparing(Token::getId))
                    .toList();
            if (!bookedTokens.isEmpty()) {
                throw new ResponseStatusException(
                        HttpStatus.CONFLICT,
                        "Token " + bookedTokens.get(0).getTokenNumber()
                                + " is BOOKED (online) and waiting for Lobby QR / GPS arrival check-in before it can be called."
                );
            }
            return List.of();
        }

        InterleavedAgingScheduler scheduler = agingSchedulerProvider.getIfAvailable();
        if (scheduler != null) {
            Tenant tenant = tenantRepository.findById(tenantId).orElse(null);
            java.util.Optional<Token> schedulerSelection = scheduler.pickNextToken(
                    branchId,
                    serviceId,
                    matches,
                    tenant != null && tenant.getAgingFactor() != null ? tenant.getAgingFactor() : 1,
                    tenant != null && Boolean.TRUE.equals(tenant.getVipEnabled()));
            if (schedulerSelection.isPresent()) {
                Token selected = schedulerSelection.get();
                matches.removeIf(token -> Objects.equals(token.getId(), selected.getId()));
                matches.add(0, selected);
            }
        }
        return matches;
    }

    private boolean serviceCodeMatches(
            Token token,
            Map<Long, ServiceEntity> servicesById,
            String targetCode) {
        ServiceEntity tokenService = token.getServiceId() == null
                ? null : servicesById.get(token.getServiceId());
        return tokenService != null
                && tokenService.getServiceCode() != null
                && targetCode.equalsIgnoreCase(tokenService.getServiceCode().trim());
    }

    public List<Token> findDispatchCandidates(Long tenantId, Long branchId, Long serviceId) {
        LocalDate minimumDispatchDate = LocalDate.now().minusDays(1);
        LocalDateTime now = LocalDateTime.now();
        List<Token> candidates = new ArrayList<>();

        for (Token token : tokenRepository
                .findByTenantIdAndBranchIdOrderByIssuedAtAsc(tenantId, branchId)) {
            LocalDate issuedDate = token.getIssuedAt() == null
                    ? null : token.getIssuedAt().toLocalDate();
            if (!Objects.equals(token.getServiceId(), serviceId)
                    || token.getStatus() == null
                    || !DISPATCHABLE_WAITING_STATUSES
                    .contains(token.getStatus().toUpperCase(Locale.ROOT))
                    || Boolean.FALSE.equals(token.getDocsVerified())) {
                continue;
            }
            if (issuedDate != null && issuedDate.isBefore(minimumDispatchDate)) continue;

            if (Boolean.TRUE.equals(token.getIsRoamLocked())
                    && token.getRoamUntil() != null
                    && !token.getRoamUntil().isAfter(now)) {
                token.setIsRoamLocked(false);
                token.setRoamUntil(null);
                tokenRepository.save(token);
            }
            if (!Boolean.TRUE.equals(token.getIsRoamLocked())) {
                candidates.add(token);
            }
        }
        return candidates;
    }

    public String noDispatchCandidatesMessage(
            Long tenantId,
            Long branchId,
            Long serviceId,
            String serviceCode) {
        LocalDate minimumDispatchDate = LocalDate.now().minusDays(1);
        LocalDateTime now = LocalDateTime.now();
        List<Token> serviceTokens = tokenRepository
                .findByTenantIdAndBranchIdOrderByIssuedAtAsc(tenantId, branchId)
                .stream()
                .filter(token -> Objects.equals(token.getServiceId(), serviceId))
                .filter(token -> token.getIssuedAt() == null
                        || !token.getIssuedAt().toLocalDate().isBefore(minimumDispatchDate))
                .toList();
        long bookedCount = serviceTokens.stream()
                .filter(token -> "BOOKED".equalsIgnoreCase(token.getStatus()))
                .count();
        long holdDocsCount = serviceTokens.stream()
                .filter(token -> "HOLD_DOCS".equalsIgnoreCase(token.getStatus()))
                .count();
        Map<Long, String> serviceCodes = serviceRepository.findByTenantIdAndBranchId(tenantId, branchId)
                .stream()
                .filter(service -> !Boolean.FALSE.equals(service.getIsActive()))
                .collect(java.util.stream.Collectors.toMap(
                        ServiceEntity::getId,
                        service -> service.getServiceCode() == null
                                ? "Service #" + service.getId() : service.getServiceCode(),
                        (first, ignored) -> first
                ));
        Map<Long, Long> readyCounts = tokenRepository
                .findByTenantIdAndBranchIdOrderByIssuedAtAsc(tenantId, branchId)
                .stream()
                .filter(token -> token.getServiceId() != null)
                .filter(token -> token.getStatus() != null
                        && DISPATCHABLE_WAITING_STATUSES.contains(token.getStatus().toUpperCase(Locale.ROOT)))
                .filter(token -> !Boolean.FALSE.equals(token.getDocsVerified()))
                .filter(token -> !Boolean.TRUE.equals(token.getIsRoamLocked())
                        || token.getRoamUntil() != null && !token.getRoamUntil().isAfter(now))
                .filter(token -> token.getIssuedAt() == null
                        || !token.getIssuedAt().toLocalDate().isBefore(minimumDispatchDate))
                .collect(java.util.stream.Collectors.groupingBy(
                        Token::getServiceId,
                        java.util.stream.Collectors.counting()
                ));
        List<String> otherWaitingServices = readyCounts.entrySet().stream()
                .filter(entry -> !Objects.equals(entry.getKey(), serviceId))
                .map(entry -> serviceCodes.getOrDefault(entry.getKey(), "Service #" + entry.getKey())
                        + " (" + entry.getValue() + " ready)")
                .sorted()
                .toList();

        String serviceLabel = serviceCode == null || serviceCode.isBlank()
                ? String.valueOf(serviceId) : serviceCode;
        List<String> reasons = new ArrayList<>();
        if (bookedCount > 0) {
            reasons.add(bookedCount + (bookedCount == 1
                    ? " token is still BOOKED awaiting Lobby QR check-in"
                    : " tokens are still BOOKED awaiting Lobby QR check-in"));
        }
        if (holdDocsCount > 0) {
            reasons.add(holdDocsCount + (holdDocsCount == 1
                    ? " token is on HOLD_DOCS awaiting document verification"
                    : " tokens are on HOLD_DOCS awaiting document verification"));
        }
        String diagnostic = reasons.isEmpty() ? "" : " (" + String.join("; ", reasons) + ")";
        String message = "No READY tokens for " + serviceLabel
                + " on Branch #" + branchId + diagnostic + ".";
        if (!otherWaitingServices.isEmpty()) {
            String firstService = otherWaitingServices.get(0).split(" \\(")[0];
            message += " Waiting tokens exist for: " + String.join(", ", otherWaitingServices)
                    + ". Select " + firstService + " in the Service dropdown.";
        }
        return message;
    }

    void ensureOnlineBookingAllowed(
            String source,
            Long tenantId,
            Long customerId,
            Long serviceId,
            LocalDateTime now) {
        ensureOnlineBookingAllowed(source, tenantId, customerId, serviceId, now, now.toLocalDate());
    }

    private void ensureOnlineBookingAllowed(
            String source,
            Long tenantId,
            Long customerId,
            Long serviceId,
            LocalDateTime now,
            LocalDate queueDate) {
        if (!ONLINE_BOOKING_SOURCES.contains(source) || customerId == null) return;

        List<Long> customerIds = new ArrayList<>(List.of(customerId));
        String customerPhone = customerRepository.findById(customerId)
                .filter(customer -> tenantId.equals(customer.getTenantId()))
                .map(Customer::getPhone)
                .orElse(null);
        if (customerPhone != null && !customerPhone.isBlank()) {
            customerRepository.findByTenantIdAndPhone(tenantId, customerPhone)
                    .map(Customer::getId)
                    .filter(matchedCustomerId -> !customerIds.contains(matchedCustomerId))
                    .ifPresent(customerIds::add);
        }

        LocalDate today = now.toLocalDate();
        for (Long candidateCustomerId : customerIds) {
            Token existing = tokenRepository
                    .findByTenantIdAndCustomerIdOrderByIssuedAtDesc(tenantId, candidateCustomerId)
                    .stream()
                    .filter(token -> ONLINE_BOOKING_SOURCES.contains(
                            String.valueOf(token.getSource()).toUpperCase(Locale.ROOT)))
                    .filter(token -> token.getStatus() != null
                            && PREVIOUS_DAY_ACTIVE_STATUSES.contains(token.getStatus().toUpperCase(Locale.ROOT)))
                    .filter(token -> token.getIssuedAt() != null
                            && !token.getIssuedAt().toLocalDate().isBefore(today))
                    .findFirst()
                    .orElse(null);
            if (existing != null) {
                throw new ActiveTokenAlreadyExistsException(
                        existing.getId(),
                        existing.getTokenNumber(),
                        existing.getTenantId(),
                        existing.getBranchId(),
                        existing.getServiceId(),
                        existing.getStatus(),
                        existing.getIssuedAt().toLocalDate()
                );
            }
        }
    }

    private void logTokenEvent(
            Token token,
            String eventType,
            String fromStatus,
            String toStatus) {

        TokenEvent event = new TokenEvent();
        event.setTenantId(token.getTenantId());
        event.setBranchId(token.getBranchId());
        event.setTokenId(token.getId());
        event.setCounterId(token.getCounterId());
        event.setEventType(eventType);
        event.setFromStatus(fromStatus);
        event.setToStatus(toStatus);
        tokenEventRepository.save(event);
    }

    @Transactional
    public Token checkInToken(Long tenantId, Long tokenId) {
        Token token = tokenRepository
                .findByTenantIdAndId(tenantId, tokenId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Token not found"
                ));

        validateArrivalDate(token);
        if (!"BOOKED".equals(token.getStatus())) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Only BOOKED tokens can check in"
            );
        }

        String previousStatus = token.getStatus();
        if (tokenReadinessCheckService.hasMissingRequiredDocs(token)) {
            token.setStatus("HOLD_DOCS");
        } else {
            token.setStatus("READY");
        }
        token.setIsRoamLocked(false);
        token.setArrivedAt(LocalDateTime.now());

        Token savedToken = tokenRepository.save(token);
        logTokenEvent(savedToken, "ARRIVAL_CHECK_IN", previousStatus, savedToken.getStatus());
        notificationService.publishTokenNotification(
                savedToken,
                "ARRIVAL_VERIFIED",
                "Arrival verified",
                "Arrival verified for token " + savedToken.getTokenNumber()
                        + ". The Customer Console now shows its live queue status and next action."
        );
        notificationService.publishTokenEmail(
                savedToken,
                "ARRIVAL_VERIFIED",
                "Arrival verified",
                "Arrival has been verified for token " + savedToken.getTokenNumber() + "."
        );
        queueWebSocketPublisher.publishBranchUpdate(tenantId, savedToken.getBranchId(), "ARRIVAL_VERIFIED", savedToken);
        notificationService.notifyApproachingQueue(tenantId, savedToken.getBranchId());
        waitPredictionService.recalculateAllActivePredictions(tenantId, savedToken.getBranchId(), savedToken.getServiceId());
        return savedToken;
    }

    public void validateArrivalDate(Token token) {
        LocalDate today = LocalDate.now(ZoneId.systemDefault());
        LocalDate visitDate = token.getIssuedAt() == null
                ? today
                : token.getIssuedAt().toLocalDate();
        if (visitDate.isAfter(today)) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "This token is booked for Tomorrow (" + visitDate
                            + "). Arrival check-in and service are only available on " + visitDate + "."
            );
        }
        if (visitDate.isBefore(today)) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "This token has expired (scheduled for " + visitDate + ")."
            );
        }
    }

    @Transactional
    public Token callNextToken(
            Long tenantId,
            Long branchId,
            Long serviceId,
            Long counterId) {

        Counter counter = counterRepository.findById(counterId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Counter not found"));
        Long effectiveTenantId = counter.getTenantId() != null ? counter.getTenantId() : tenantId;
        Long effectiveBranchId = counter.getBranchId() != null
                ? counter.getBranchId()
                : branchId != null ? branchId : 1L;
        Long effectiveServiceId = serviceId != null ? serviceId : counter.getServiceId();
        if (effectiveServiceId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A service is required for this counter");
        }
        ServiceEntity service = resolveDispatchService(effectiveBranchId, effectiveServiceId);
        if (service.getTenantId() != null) {
            effectiveTenantId = service.getTenantId();
        }
        clearStaleCounterOccupancy(counter);
        if (counter.getCurrentTokenId() != null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Counter is already occupied");
        }

        List<Token> branchTokens = tokenRepository
                .findByTenantIdAndBranchIdOrderByIssuedAtAsc(effectiveTenantId, effectiveBranchId);
        Long requestedCounterId = counterId;

        boolean counterBusy = branchTokens.stream()
                .anyMatch(token ->
                        requestedCounterId.equals(token.getCounterId())
                                && (token.getIssuedAt() == null
                                || !token.getIssuedAt().toLocalDate().isBefore(LocalDate.now().minusDays(1)))
                                && token.getStatus() != null
                                && ACTIVE_COUNTER_STATUSES.contains(token.getStatus().toUpperCase(Locale.ROOT))
                );

        if (counterBusy) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Counter is already occupied"
            );
        }

        List<Token> waitingTokens = List.of();
        ResponseStatusException noRequestedServiceTokens = null;
        try {
            waitingTokens = findCallableTokens(effectiveTenantId, effectiveBranchId, effectiveServiceId);
        } catch (ResponseStatusException exception) {
            if (exception.getStatusCode().value() != HttpStatus.CONFLICT.value()) throw exception;
            noRequestedServiceTokens = exception;
        }
        if (waitingTokens.isEmpty()
                && counter.getServiceId() != null
                && !Objects.equals(counter.getServiceId(), effectiveServiceId)) {
            ServiceEntity counterService = resolveDispatchService(effectiveBranchId, counter.getServiceId());
            List<Token> counterServiceCandidates;
            try {
                counterServiceCandidates = findCallableTokens(
                        counterService.getTenantId() == null ? effectiveTenantId : counterService.getTenantId(),
                        effectiveBranchId,
                        counterService.getId());
            } catch (ResponseStatusException exception) {
                if (exception.getStatusCode().value() != HttpStatus.CONFLICT.value()) throw exception;
                if (noRequestedServiceTokens == null) noRequestedServiceTokens = exception;
                counterServiceCandidates = List.of();
            }
            if (!counterServiceCandidates.isEmpty()) {
                effectiveServiceId = counterService.getId();
                service = counterService;
                effectiveTenantId = counterService.getTenantId() == null
                        ? effectiveTenantId : counterService.getTenantId();
                waitingTokens = counterServiceCandidates;
            }
        }
        if (waitingTokens.isEmpty()) {
            if (noRequestedServiceTokens != null) throw noRequestedServiceTokens;
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    noDispatchCandidatesMessage(
                            effectiveTenantId,
                            effectiveBranchId,
                            effectiveServiceId,
                            service.getServiceCode())
            );
        }

        Token token = waitingTokens.get(0);
        if (("DISABLED".equalsIgnoreCase(token.getPriorityTier())
                || "PWD_DISABLED".equalsIgnoreCase(token.getPriorityTier()))
                && !Boolean.TRUE.equals(counter.getIsWheelchairAccessible())) {
            List<Counter> branchCounters = counterRepository.findByTenantIdAndBranchId(
                    effectiveTenantId,
                    effectiveBranchId
            );
            branchCounters.forEach(this::clearStaleCounterOccupancy);
            List<Counter> availableAccessibleCounters = branchCounters.stream()
                    .filter(candidate -> "OPEN".equalsIgnoreCase(candidate.getStatus()))
                    .filter(candidate -> candidate.getCurrentTokenId() == null)
                    .filter(candidate -> Boolean.TRUE.equals(candidate.getIsWheelchairAccessible()))
                    .toList();
            CounterRingManager counterRingManager = counterRingManagerProvider.getIfAvailable();
            java.util.Optional<Counter> accessibleCounter = counterRingManager == null
                    ? availableAccessibleCounters.stream().findFirst()
                    : counterRingManager.selectNextCounter(
                            effectiveBranchId,
                            effectiveServiceId,
                            availableAccessibleCounters,
                            true
                    );
            if (accessibleCounter.isPresent()) {
                counter = accessibleCounter.get();
                counterId = counter.getId();
            }
        }

        String previousStatus = token.getStatus();
        token.setTenantId(effectiveTenantId);
        token.setBranchId(effectiveBranchId);
        token.setServiceId(effectiveServiceId);
        token.setCounterId(counterId);
        token.setStatus("CALLED");
        token.setCalledAt(LocalDateTime.now());

        Token savedToken = tokenRepository.save(token);
        counter.setCurrentTokenId(savedToken.getId());
        counterRepository.save(counter);
        logTokenEvent(savedToken, "TOKEN_CALLED", previousStatus, "CALLED");
        String counterLabel = counterRepository.findById(counterId)
                .map(Counter::getCounterLabel)
                .orElse("Counter " + counterId);
        notificationService.publishTokenNotification(
                savedToken,
                "TURN_CALLED",
                "It's your turn",
                "Token " + savedToken.getTokenNumber() + " — please proceed to " + counterLabel + " now."
        );
        notificationService.publishTokenEmail(
                savedToken,
                "TURN_CALLED",
                "It's your turn",
                "Your turn has been called. Please proceed to " + counterLabel + "."
        );
        queueWebSocketPublisher.publishBranchUpdate(effectiveTenantId, effectiveBranchId, "TOKEN_CALLED", savedToken);
        notificationService.notifyApproachingQueue(effectiveTenantId, effectiveBranchId);
        waitPredictionService.recalculateAllActivePredictions(effectiveTenantId, effectiveBranchId, effectiveServiceId);
        return savedToken;
    }

    public void clearStaleCounterOccupancy(Counter counter) {
        Long currentTokenId = counter.getCurrentTokenId();
        if (currentTokenId == null) return;

        LocalDate today = LocalDate.now();
        boolean activeAssignment = tokenRepository.findById(currentTokenId)
                .filter(token -> token.getIssuedAt() == null
                        || !token.getIssuedAt().toLocalDate().isBefore(today.minusDays(1)))
                .filter(token -> Objects.equals(token.getCounterId(), counter.getId()))
                .filter(token -> token.getStatus() != null
                        && ACTIVE_COUNTER_STATUSES.contains(token.getStatus().toUpperCase(Locale.ROOT)))
                .isPresent();
        if (!activeAssignment) {
            counter.setCurrentTokenId(null);
            counterRepository.save(counter);
        }
    }

    @Transactional
    public Token deferNotArrived(Long tenantId, Long tokenId) {
        Token token = tokenRepository.findByTenantIdAndId(tenantId, tokenId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Token not found"));
        if (token.getStatus() == null || !ACTIVE_COUNTER_STATUSES.contains(
                token.getStatus().toUpperCase(Locale.ROOT))) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Only called or in-service tokens can be pushed back"
            );
        }

        String previousStatus = token.getStatus();
        Long counterId = token.getCounterId();
        if (counterId != null) {
            counterRepository.findById(counterId)
                    .filter(counter -> Objects.equals(counter.getTenantId(), tenantId)
                            && Objects.equals(counter.getBranchId(), token.getBranchId()))
                    .ifPresent(counter -> {
                        if (Objects.equals(counter.getCurrentTokenId(), token.getId())) {
                            counter.setCurrentTokenId(null);
                            counterRepository.save(counter);
                        }
                    });
        }

        LocalDateTime now = LocalDateTime.now();
        LocalDateTime deferUntil = now.plusMinutes(2);
        LocalDateTime endOfQueueDay = now.toLocalDate().atTime(LocalTime.MAX);
        if (deferUntil.isAfter(endOfQueueDay)) deferUntil = endOfQueueDay;
        token.setStatus("READY");
        token.setCounterId(null);
        token.setCalledAt(null);
        token.setServiceStartedAt(null);
        token.setSnoozeCount((token.getSnoozeCount() == null ? 0 : token.getSnoozeCount()) + 1);
        token.setIssuedAt(deferUntil);

        Token savedToken = tokenRepository.save(token);
        logTokenEvent(savedToken, "TOKEN_DEFERRED_NOT_ARRIVED", previousStatus, "READY");
        queueWebSocketPublisher.publishBranchUpdate(
                tenantId, savedToken.getBranchId(), "TOKEN_DEFERRED", savedToken
        );
        notificationService.notifyApproachingQueue(tenantId, savedToken.getBranchId());
        waitPredictionService.recalculateAllActivePredictions(
                tenantId, savedToken.getBranchId(), savedToken.getServiceId()
        );
        return savedToken;
    }

    @Transactional
    public Map<String, Integer> resetTodayQueue(Long tenantId, Long branchId, Long serviceId) {
        LocalDate today = LocalDate.now();
        LocalDateTime start = today.atStartOfDay();
        LocalDateTime end = today.plusDays(1).atStartOfDay();
        List<Token> allTodayTokens = tokenRepository
                .findByTenantIdAndBranchIdAndIssuedAtGreaterThanEqualAndIssuedAtLessThanOrderByIssuedAtAsc(
                        tenantId, branchId, start, end
                );
        List<Token> todayTokens = allTodayTokens.stream()
                .filter(token -> serviceId == null || Objects.equals(serviceId, token.getServiceId()))
                .toList();

        int cancelledCount = 0;
        LocalDateTime resetAt = LocalDateTime.now();
        for (Token token : todayTokens) {
            boolean completed = "COMPLETED".equalsIgnoreCase(token.getStatus());
            boolean selectedForStatusReset = serviceId == null
                    || (token.getStatus() != null
                    && RESET_ACTIVE_STATUSES.contains(token.getStatus().toUpperCase(Locale.ROOT)));
            boolean changed = token.getCapacityResetAt() == null;
            token.setCapacityResetAt(resetAt);
            if (!completed && selectedForStatusReset) {
                String previousStatus = token.getStatus();
                token.setStatus("CANCELLED");
                token.setCounterId(null);
                changed = true;
                if (!"CANCELLED".equalsIgnoreCase(previousStatus)) {
                    Token cancelledToken = tokenRepository.save(token);
                    logTokenEvent(cancelledToken, "QUEUE_RESET_CANCELLED", previousStatus, "CANCELLED");
                    cancelledCount++;
                    continue;
                }
                cancelledCount++;
            }
            if (changed) tokenRepository.save(token);
        }

        Set<Long> selectedServiceTokenIds = allTodayTokens.stream()
                .filter(token -> serviceId == null || Objects.equals(serviceId, token.getServiceId()))
                .map(Token::getId)
                .collect(java.util.stream.Collectors.toSet());
        List<Counter> counters = counterRepository.findByTenantIdAndBranchId(tenantId, branchId).stream()
                .filter(counter -> serviceId == null
                        || Objects.equals(counter.getServiceId(), serviceId)
                        || selectedServiceTokenIds.contains(counter.getCurrentTokenId()))
                .toList();
        for (Counter counter : counters) {
            counter.setCurrentTokenId(null);
            if ("DRAINING".equalsIgnoreCase(counter.getStatus())
                    || "PAUSED".equalsIgnoreCase(counter.getStatus())) {
                counter.setStatus("OPEN");
            }
            if (counter.getAssignedStaffId() != null
                    && !userRepository.existsById(counter.getAssignedStaffId())) {
                counter.setAssignedStaffId(null);
            }
            counterRepository.save(counter);
        }

        serviceSequenceService.resetTodaySequences(tenantId, branchId, serviceId);
        return Map.of("cancelledTokens", cancelledCount, "unlockedCounters", counters.size());
    }

    @Scheduled(cron = "0 5 0 * * *")
    @Transactional
    public void expirePreviousDayActiveTokens() {
        LocalDateTime todayStart = LocalDate.now().atStartOfDay();
        List<Token> previousDayActiveTokens = tokenRepository.findAll().stream()
                .filter(token -> token.getIssuedAt() != null && token.getIssuedAt().isBefore(todayStart))
                .filter(token -> PREVIOUS_DAY_ACTIVE_STATUSES.contains(
                        token.getStatus().toUpperCase(Locale.ROOT)))
                .toList();

        for (Token token : previousDayActiveTokens) {
            String previousStatus = token.getStatus();
            token.setStatus("EXPIRED_DAY_END");
            Token expiredToken = tokenRepository.save(token);
            logTokenEvent(expiredToken, "TOKEN_EXPIRED_DAY_END", previousStatus, "EXPIRED_DAY_END");
            if (token.getCounterId() != null) {
                counterRepository.findById(token.getCounterId()).ifPresent(counter -> {
                    if (Objects.equals(counter.getCurrentTokenId(), token.getId())) {
                        counter.setCurrentTokenId(null);
                    }
                    counterRepository.save(counter);
                });
            }
        }
    }

    @Transactional
    public Token startService(Long tenantId, Long tokenId) {
        Token token = tokenRepository
                .findByTenantIdAndId(tenantId, tokenId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Token not found"
                ));

        if ("SERVING".equalsIgnoreCase(token.getStatus())
                || "IN_SERVICE".equalsIgnoreCase(token.getStatus())) {
            return token;
        }
        if (!"CALLED".equalsIgnoreCase(token.getStatus())) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Only CALLED tokens can start service"
            );
        }

        String previousStatus = token.getStatus();
        token.setStatus("IN_SERVICE");
        token.setServiceStartedAt(LocalDateTime.now());

        Token savedToken = tokenRepository.save(token);
        logTokenEvent(savedToken, "SERVICE_STARTED", previousStatus, "IN_SERVICE");
        queueWebSocketPublisher.publishBranchUpdate(
                savedToken.getTenantId(), savedToken.getBranchId(), "SERVICE_STARTED", savedToken);
        waitPredictionService.recalculateAllActivePredictions(
                savedToken.getTenantId(), savedToken.getBranchId(), savedToken.getServiceId());
        return savedToken;
    }

    @Transactional
    public Token completeService(Long tenantId, Long tokenId) {
        Token token = tokenRepository
                .findByTenantIdAndId(tenantId, tokenId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Token not found"
                ));

        if (!"IN_SERVICE".equals(token.getStatus())) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Only IN_SERVICE tokens can be completed"
            );
        }

        String previousStatus = token.getStatus();
        token.setStatus("COMPLETED");
        token.setCompletedAt(LocalDateTime.now());

        Token savedToken = tokenRepository.save(token);
        if (token.getCounterId() != null) {
            autoDispatchBufferServiceProvider.ifAvailable(autoDispatchBufferService ->
                    autoDispatchBufferService.cancelAutoDispatch(
                            tenantId,
                            token.getBranchId(),
                            token.getCounterId()
                    )
            );
            counterRepository.findById(token.getCounterId()).ifPresent(counter -> {
                counter.setCurrentTokenId(null);
                if ("DRAINING".equalsIgnoreCase(counter.getStatus())) {
                    counter.setStatus("PAUSED");
                }
                counterRepository.save(counter);
            });
        }
        logTokenEvent(savedToken, "SERVICE_COMPLETED", previousStatus, "COMPLETED");
        notificationService.publishTokenEmail(
                savedToken,
                "SERVICE_COMPLETED",
                "Service completed",
                "Service for token " + savedToken.getTokenNumber() + " has been completed."
        );
        queueWebSocketPublisher.publishBranchUpdate(tenantId, savedToken.getBranchId(), "SERVICE_COMPLETED", savedToken);
        notificationService.notifyApproachingQueue(tenantId, savedToken.getBranchId());
        waitPredictionService.recalculateAllActivePredictions(tenantId, savedToken.getBranchId(), savedToken.getServiceId());
        return savedToken;
    }

    @Transactional
    public Token cancelPublicToken(Long tenantId, Long tokenId, String recoveryPin) {
        Token token = tokenRepository.findByTenantIdAndId(tenantId, tokenId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Token not found"));
        if (recoveryPin == null
                || !recoveryPin.matches("[0-9]{4}")
                || token.getRecoveryPin() == null
                || !MessageDigest.isEqual(
                token.getRecoveryPin().getBytes(StandardCharsets.UTF_8),
                recoveryPin.getBytes(StandardCharsets.UTF_8))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Recovery PIN does not match this token");
        }
        LocalDate tokenDate = token.getIssuedAt() == null
                ? LocalDate.now()
                : token.getIssuedAt().toLocalDate();
        if (tokenDate.isBefore(LocalDate.now())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Only today or future tokens can be cancelled");
        }
        if (token.getStatus() == null || !Set.of(
                "BOOKED", "READY", "HOLD_DOCS", "RECOVERY_QUEUED", "NO_SHOW_GRACE"
        ).contains(token.getStatus().toUpperCase(Locale.ROOT))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This token can no longer be cancelled");
        }

        String previousStatus = token.getStatus();
        token.setStatus("CANCELLED");
        Token savedToken = tokenRepository.save(token);
        clearAssignedCounter(token);
        logTokenEvent(savedToken, "TOKEN_CANCELLED", previousStatus, "CANCELLED");
        notificationService.publishTokenNotification(
                savedToken,
                "TOKEN_CANCELLED",
                "Token cancelled",
                "Token " + savedToken.getTokenNumber() + " was cancelled and its queue place released."
        );
        queueWebSocketPublisher.publishBranchUpdate(tenantId, savedToken.getBranchId(), "TOKEN_CANCELLED", savedToken);
        notificationService.notifyApproachingQueue(tenantId, savedToken.getBranchId());
        waitPredictionService.refreshActivePredictions(tenantId, savedToken.getBranchId(), savedToken.getServiceId());
        return savedToken;
    }

    private void clearAssignedCounter(Token token) {
        if (token.getCounterId() == null) return;
        counterRepository.findById(token.getCounterId()).ifPresent(counter -> {
            counter.setCurrentTokenId(null);
            counterRepository.save(counter);
        });
    }

    @Transactional
    public Token restorePublicToken(Long tenantId, Long tokenId, String recoveryPin) {
        Token token = tokenRepository.findByTenantIdAndId(tenantId, tokenId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Token not found"));
        if (recoveryPin == null
                || !recoveryPin.matches("[0-9]{4}")
                || token.getRecoveryPin() == null
                || !MessageDigest.isEqual(
                token.getRecoveryPin().getBytes(StandardCharsets.UTF_8),
                recoveryPin.getBytes(StandardCharsets.UTF_8))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Recovery PIN does not match this token");
        }
        if (!"CANCELLED".equals(token.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Only cancelled tokens can be restored");
        }
        ZoneId zoneId = ZoneId.systemDefault();
        LocalDate queueDate = LocalDate.now(zoneId);
        if (token.getIssuedAt() == null || !token.getIssuedAt().toLocalDate().equals(queueDate)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Only today's cancelled tokens can be restored");
        }

        LocalDateTime dayStart = queueDate.atStartOfDay();
        LocalDateTime dayEnd = dayStart.plusDays(1);
        tokenRepository
                .findFirstByTenantIdAndCustomerIdAndServiceIdAndStatusInAndIssuedAtGreaterThanEqualAndIssuedAtLessThanOrderByIssuedAtAsc(
                        tenantId,
                        token.getCustomerId(),
                        token.getServiceId(),
                        ACTIVE_PUBLIC_BOOKING_STATUSES,
                        dayStart,
                        dayEnd
                )
                .filter(activeToken -> !activeToken.getId().equals(tokenId))
                .ifPresent(activeToken -> {
                    throw new ResponseStatusException(
                            HttpStatus.CONFLICT,
                            "An active token already exists for this service"
                    );
                });

        String previousStatus = token.getStatus();
        token.setStatus(token.getArrivedAt() == null ? "BOOKED" : "READY");
        token.setIssuedAt(LocalDateTime.now(zoneId));
        token.setIsRoamLocked(false);
        token.setRoamUntil(null);
        Token savedToken = tokenRepository.save(token);
        logTokenEvent(savedToken, "TOKEN_RESTORED", previousStatus, savedToken.getStatus());
        notificationService.publishTokenNotification(
                savedToken,
                "TOKEN_RESTORED",
                "Token restored",
                "Token " + savedToken.getTokenNumber() + " has been restored to the queue."
        );
        queueWebSocketPublisher.publishBranchUpdate(tenantId, savedToken.getBranchId(), "TOKEN_RESTORED", savedToken);
        notificationService.notifyApproachingQueue(tenantId, savedToken.getBranchId());
        waitPredictionService.recalculateAllActivePredictions(tenantId, savedToken.getBranchId(), savedToken.getServiceId());
        return savedToken;
    }

    @Transactional
    public Token recoverTicket(
            Long tenantId,
            Long branchId,
            String tokenNumber,
            String recoveryPin) {

        String normalizedRecoveryPin = recoveryPin == null ? null : recoveryPin.trim();
        if (tokenNumber == null
                || tokenNumber.isBlank()
                || normalizedRecoveryPin == null
                || !normalizedRecoveryPin.matches("[0-9]{4}")) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Invalid recovery details"
            );
        }

        List<Token> matchingTokens = tokenRepository
                .findByTenantIdAndBranchIdAndTokenNumberAndRecoveryPin(
                        tenantId,
                        branchId,
                        tokenNumber.trim().toUpperCase(Locale.ROOT),
                        normalizedRecoveryPin
                );

        if (matchingTokens.isEmpty()) {
            throw new ResponseStatusException(
                    HttpStatus.NOT_FOUND,
                    "Invalid token number or recovery PIN"
            );
        }

        if (matchingTokens.size() > 1) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Multiple matching tickets found"
            );
        }

        Token token = matchingTokens.get(0);
        return "CANCELLED".equalsIgnoreCase(token.getStatus())
                ? restorePublicToken(tenantId, token.getId(), normalizedRecoveryPin)
                : token;
    }
}
