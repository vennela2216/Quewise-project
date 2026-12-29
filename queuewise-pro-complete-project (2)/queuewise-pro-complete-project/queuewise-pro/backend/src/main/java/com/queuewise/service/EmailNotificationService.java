package com.queuewise.service;

import jakarta.mail.internet.AddressException;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.MailException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

@Service
public class EmailNotificationService {

    private static final Logger log = LoggerFactory.getLogger(EmailNotificationService.class);

    @Autowired(required = false)
    private JavaMailSender mailSender;

    @Value("${spring.mail.username:}")
    private String mailUsername;

    @Value("${spring.mail.password:}")
    private String mailPassword;

    @Async
    public void sendTokenEmailAsync(String toEmail, String subject, String body) {
        sendEmail(toEmail, subject, body, false);
    }

    public void sendTestEmail(String toEmail) {
        sendEmail(toEmail, "QueueWise Gmail delivery test", "QueueWise Pro Gmail SMTP test message.", true);
    }

    private void sendEmail(String toEmail, String subject, String body, boolean propagateFailure) {
        if (toEmail == null || toEmail.isBlank()) {
            if (propagateFailure) throw new IllegalArgumentException("Recipient email is required");
            return;
        }
        try {
            new InternetAddress(toEmail.trim()).validate();
        } catch (AddressException exception) {
            log.warn("Skipping email notification for invalid address: {}", toEmail);
            if (propagateFailure) throw new IllegalArgumentException("Recipient email address is invalid", exception);
            return;
        }

        if (mailUsername == null || mailUsername.isBlank()
                || mailPassword == null || mailPassword.isBlank()) {
            String diagnostic = "[GMAIL-CONFIG-MISSING] spring.mail.username or spring.mail.password is empty! Set MAIL_USERNAME and 16-char Gmail App Password MAIL_PASSWORD in application.properties or environment variables.";
            System.err.println(diagnostic);
            log.error(diagnostic);
            if (propagateFailure) throw new IllegalStateException(diagnostic);
            return;
        }
        if (mailSender == null) {
            String diagnostic = "JavaMailSender is not configured";
            System.err.println("[GMAIL-SEND-FAILED] " + diagnostic);
            log.error("[GMAIL-SEND-FAILED] {}", diagnostic);
            if (propagateFailure) throw new IllegalStateException(diagnostic);
            return;
        }

        try {
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, "UTF-8");
            helper.setFrom(mailUsername.trim());
            helper.setTo(toEmail.trim());
            helper.setSubject(subject);
            helper.setText(body, false);
            mailSender.send(message);
            String diagnostic = "[GMAIL-SENT-SUCCESS] Sent '" + subject + "' to " + toEmail.trim();
            System.out.println(diagnostic);
            log.info(diagnostic);
        } catch (MailException | jakarta.mail.MessagingException exception) {
            String reason = exception.getMessage() == null ? "Gmail SMTP delivery failed" : exception.getMessage();
            System.err.println("[GMAIL-SEND-FAILED] " + reason);
            log.error("[GMAIL-SEND-FAILED] Recipient: {} | Subject: {}", toEmail.trim(), subject, exception);
            if (propagateFailure) throw new IllegalStateException(reason, exception);
        }
    }
}
