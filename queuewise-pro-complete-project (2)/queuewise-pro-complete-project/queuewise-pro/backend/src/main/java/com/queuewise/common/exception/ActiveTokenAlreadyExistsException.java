package com.queuewise.common.exception;

import java.time.LocalDate;

public class ActiveTokenAlreadyExistsException extends RuntimeException {

    private final Long tokenId;
    private final String tokenNo;
    private final Long tenantId;
    private final Long branchId;
    private final Long serviceId;
    private final String status;
    private final LocalDate scheduledDate;

    public ActiveTokenAlreadyExistsException(
            Long tokenId,
            String tokenNo,
            Long tenantId,
            Long branchId,
            Long serviceId,
            String status,
            LocalDate scheduledDate) {
        super("You already have an active token (ID " + tokenId + ", " + tokenNo + ", status " + status
                + ") scheduled for " + dateLabel(scheduledDate)
                + ". Complete or cancel it before booking another token.");
        this.tokenId = tokenId;
        this.tokenNo = tokenNo;
        this.tenantId = tenantId;
        this.branchId = branchId;
        this.serviceId = serviceId;
        this.status = status;
        this.scheduledDate = scheduledDate;
    }

    private static String dateLabel(LocalDate date) {
        if (date == null) return "an unknown date";
        if (date.isEqual(LocalDate.now())) return "Today (" + date + ")";
        if (date.isEqual(LocalDate.now().plusDays(1))) return "Tomorrow (" + date + ")";
        return date.toString();
    }

    public Long getTokenId() {
        return tokenId;
    }

    public String getTokenNo() {
        return tokenNo;
    }

    public Long getTenantId() {
        return tenantId;
    }

    public Long getBranchId() {
        return branchId;
    }

    public Long getServiceId() {
        return serviceId;
    }

    public String getStatus() {
        return status;
    }

    public LocalDate getScheduledDate() {
        return scheduledDate;
    }
}
