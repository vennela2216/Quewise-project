import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  BarChart3, Briefcase, Building2, GitBranch, Home, Layers,
  LogIn, LogOut, Menu, MonitorPlay, MonitorSmartphone,
  MessageSquare, QrCode, Search, Ticket, Users, X,
} from "lucide-react";
import { getUser, logout } from "../../features/dev1-auth-admin/utils/session.js";
import { counterApi } from "../../features/dev2-services-counters/api/counterApi.js";
import { v2Api } from "../api/v2Api.js";
import { getErrorMessage } from "../api/httpClient.js";
import { getSavedCustomerOrgCode } from "../../features/dev3-queue-tokens/utils/customerProfile.js";

function Brand({ user, visitorOrgCode, onNavigate }) {
  const homePath = user?.role === "ORG_ADMIN"
    ? "/admin/dashboard"
    : user?.role === "STAFF"
      ? "/staff/desk"
      : visitorOrgCode
        ? `/org/${encodeURIComponent(visitorOrgCode)}`
        : "/";
  return (
    <Link to={homePath} className="top-navbar-brand" aria-label="QueueWise Pro home" onClick={onNavigate}>
      <span className="brand-mark"><Layers size={19} /></span>
      <span>Queue<span className="brand-accent">Wise Pro</span></span>
    </Link>
  );
}

export default function Navbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const [venueExited, setVenueExited] = useState(false);
  const user = getUser();
  const isWorkspaceUser = ["ORG_ADMIN", "STAFF"].includes(user?.role);
  const orgCodeFromPath = isWorkspaceUser
    ? ""
    : location.pathname.match(/^\/org\/([^/]+)/)?.[1];
  const queryOrgCode = new URLSearchParams(location.search).get("org");
  const activeOrgCode = orgCodeFromPath
    ? decodeURIComponent(orgCodeFromPath)
    : queryOrgCode || localStorage.getItem("qw_last_org_code")
      || (!venueExited ? getSavedCustomerOrgCode() : "");

  useEffect(() => setMenuOpen(false), [location.pathname]);
  useEffect(() => {
    if (!orgCodeFromPath) return;
    setVenueExited(false);
    localStorage.setItem("qw_last_org_code", activeOrgCode);
  }, [activeOrgCode, orgCodeFromPath]);

  async function handleLogout() {
    setMenuOpen(false);
    setLogoutError("");
    setLoggingOut(true);
    if (user?.role === "STAFF") {
      try {
        const counters = await counterApi.fetchAll();
        const assigned = counters.filter((counter) =>
          counter.tenantId === user.tenantId
          && counter.branchId === user.branchId
          && counter.assignedStaffId === user.userId
        );
        for (const counter of assigned) {
          if (counter.status === "OPEN") {
            const draining = await v2Api.changeCounterBreak(counter.id, "DRAINING", user.tenantId);
            if (draining.currentTokenId == null) {
              await v2Api.changeCounterBreak(counter.id, "PAUSED", user.tenantId);
            }
          } else if (counter.status === "DRAINING" && counter.currentTokenId == null) {
            await v2Api.changeCounterBreak(counter.id, "PAUSED", user.tenantId);
          }
        }
      } catch (error) {
        setLogoutError(getErrorMessage(error));
        setLoggingOut(false);
        setMenuOpen(true);
        return;
      }
    }
    logout();
    navigate("/");
  }

  function handleExitVenue() {
    setMenuOpen(false);
    setVenueExited(true);
    localStorage.removeItem("qw_last_org_code");
  }

  const orgRoot = activeOrgCode ? `/org/${encodeURIComponent(activeOrgCode)}` : "";
  const links = isWorkspaceUser && user?.role === "ORG_ADMIN"
    ? [
        [Home, "Studio", "/admin/dashboard"],
        [Briefcase, "Services", "/admin/services"],
        [MonitorSmartphone, "Counters", "/admin/counters"],
        [GitBranch, "Routing DAG", "/admin/routing"],
        [BarChart3, "Analytics", "/admin/analytics"],
        [MessageSquare, "Feedback & CSAT", "/admin/feedback"],
        [QrCode, "Lobby QR", "/admin/kiosk-qr"],
        [MonitorPlay, "Lobby TV", user.orgCode ? `/org/${encodeURIComponent(user.orgCode)}/display` : "/display"],
      ]
    : isWorkspaceUser && user?.role === "STAFF"
      ? [
        [Home, "My Counter Desk", "/staff/desk"],
        [Ticket, "Walk-In Kiosk", "/staff/walk-in"],
        [Users, "Customer History", "/staff/customers"],
        [MessageSquare, "Visitor Feedback", "/staff/feedback"],
        [MonitorPlay, "Lobby TV", user.orgCode ? `/org/${encodeURIComponent(user.orgCode)}/display` : "/display"],
      ]
      : activeOrgCode
        ? [
      [Ticket, "Book Token", orgRoot],
      [Search, "My Ticket / Customer Console", `${orgRoot}/ticket`],
      [Ticket, "Recover Ticket", `${orgRoot}/recover`],
      [MonitorPlay, "Lobby TV", `${orgRoot}/display`],
    ]
        : [
          [Home, "Home", "/"],
          [LogIn, "Admin / Staff Login", "/login"],
          [Building2, "Register Organization", "/register-org"],
        ];

  function isActive(path) {
    if (location.pathname === path) return true;
    return !path.startsWith("/org/") && path !== "/" && location.pathname.startsWith(`${path}/`);
  }

  return (
    <header className="top-navbar">
      <Brand user={user} visitorOrgCode={activeOrgCode} onNavigate={() => setMenuOpen(false)} />
      <button
        type="button"
        className="navbar-mobile-toggle"
        aria-expanded={menuOpen}
        aria-controls="queuewise-top-navigation"
        aria-label={menuOpen ? "Close navigation" : "Open navigation"}
        onClick={() => setMenuOpen((open) => !open)}
      >
        {menuOpen ? <X size={20} /> : <Menu size={20} />}
      </button>
      <nav id="queuewise-top-navigation" className={`top-navbar-links ${menuOpen ? "is-open" : ""}`} aria-label="Main navigation">
        {links.map(([Icon, label, path]) => (
          <Link
            key={label}
            to={path}
            className={`top-navbar-link ${isActive(path) ? "active" : ""}`}
            onClick={() => setMenuOpen(false)}
          >
            <Icon size={15} />{label}
          </Link>
        ))}
        {activeOrgCode && !isWorkspaceUser ? (
          <Link to="/" className="top-navbar-link top-navbar-exit" onClick={() => {
            setMenuOpen(false);
            handleExitVenue();
          }}>
            <LogOut size={15} />Exit Venue
          </Link>
        ) : isWorkspaceUser ? (
          <button type="button" onClick={handleLogout} disabled={loggingOut} className="top-navbar-link top-navbar-exit">
            <LogOut size={15} />{loggingOut ? "Ending Shift..." : user.role === "STAFF" ? "End Shift" : "Sign Out"}
          </button>
        ) : null}
        {logoutError && <p className="alert alert-error navbar-logout-error" role="alert">{logoutError}</p>}
      </nav>
    </header>
  );
}
