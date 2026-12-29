package com.queuewise.config;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * Forwards React SPA client-side routes to index.html in production builds.
 */
@Controller
public class SpaForwardController {

    @RequestMapping(value = {
            "/",
            "/login",
            "/register-org",
            "/reset-password",
            "/admin",
            "/kiosk",
            "/services",
            "/counters",
            "/service-routing",
            "/readiness",
            "/booking",
            "/recover",
            "/staff",
            "/queue",
            "/customers",
            "/notifications",
            "/feedback",
            "/analytics"
    })
    public String forwardToSpa() {
        return "forward:/index.html";
    }
}
