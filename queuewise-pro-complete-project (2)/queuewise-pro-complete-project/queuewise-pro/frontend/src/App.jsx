import { BrowserRouter, Routes, Route, Link, Navigate, useLocation } from "react-router-dom";
import Navbar from "./shared/components/Navbar.jsx";
import Footer from "./shared/components/Footer.jsx";
import ToastContainer from "./shared/components/ToastContainer.jsx";
import LobbyDisplayTvPage from "./shared/pages/LobbyDisplayTvPage.jsx";
import { getUser } from "./features/dev1-auth-admin/utils/session.js";
import AdminDashboardPage from "./features/dev1-auth-admin/pages/AdminDashboardPage.jsx";
import KioskQrPage from "./features/dev1-auth-admin/pages/KioskQrPage.jsx";
import LandingPage from "./features/dev1-auth-admin/pages/LandingPage.jsx";
import BookingPage from "./features/dev3-queue-tokens/pages/BookingPage.jsx";
import RecoverTicketPage from "./features/dev3-queue-tokens/pages/RecoverTicketPage.jsx";
import StaffConsolePage from "./features/dev3-queue-tokens/pages/StaffConsolePage.jsx";
import StaffCustomersHistoryPage from "./features/dev3-queue-tokens/pages/StaffCustomersHistoryPage.jsx";
import AdminFeedbackPage from "./features/dev4-analytics-feedback/pages/AdminFeedbackPage.jsx";
import StaffFeedbackPage from "./features/dev4-analytics-feedback/pages/StaffFeedbackPage.jsx";
import FeedbackPage from "./features/dev4-analytics-feedback/pages/FeedbackPage.jsx";
import { getSavedCustomerOrgCode } from "./features/dev3-queue-tokens/utils/customerProfile.js";

import dev1Routes from "./features/dev1-auth-admin/routes.jsx";
import dev2Routes from "./features/dev2-services-counters/routes.jsx";
import dev3Routes from "./features/dev3-queue-tokens/routes.jsx";
import dev4Routes from "./features/dev4-analytics-feedback/routes.jsx";

const PUBLIC_ENTRY_PATHS = new Set(["/", "/login", "/register-org", "/reset-password", "/feedback"]);
const EXPLICIT_VISITOR_PATHS = new Set([
  "/org/:orgCode",
  "/org/:orgCode/book",
  "/org/:orgCode/ticket",
  "/org/:orgCode/console",
  "/org/:orgCode/console/:tokenId",
  "/org/:orgCode/recover",
  "/org/:orgCode/display",
  "/ticket",
  "/console",
  "/recover",
]);

function QueueWiseLogo() {
  return (
    <svg className="queuewise-logo" viewBox="0 0 48 48" role="img" aria-label="QueueWise Pro">
      <defs>
        <linearGradient id="queuewise-logo-gradient" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#818cf8" />
          <stop offset="1" stopColor="#fb7185" />
        </linearGradient>
        <filter id="queuewise-logo-shadow" x="-30%" y="-30%" width="160%" height="170%">
          <feDropShadow dx="0" dy="4" stdDeviation="3" floodColor="#312e81" floodOpacity=".28" />
        </filter>
      </defs>
      <path d="M24 3 43 14v20L24 45 5 34V14L24 3Z" fill="url(#queuewise-logo-gradient)" filter="url(#queuewise-logo-shadow)" />
      <path d="M15 17h12a6 6 0 0 1 0 12h-5m0 0 4-4m-4 4 4 4m3-16h4v12h-4" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PublicHeader() {
  return (
    <header className="public-header">
      <Link to="/" className="public-brand" aria-label="QueueWise Pro home">
        <QueueWiseLogo />
      </Link>
      <nav className="public-header-actions" aria-label="Account">
        <Link to="/login" className="public-pill">Sign In</Link>
        <Link to="/register-org" className="public-pill public-pill-primary">Register Org</Link>
      </nav>
    </header>
  );
}

function NotFoundPage() {
  return (
    <div className="container">
      <div className="card empty-state" style={{ maxWidth: 520, margin: "48px auto" }}>
        <div className="empty-state-icon">404</div>
        <h2>Page Not Found</h2>
        <p className="muted-text" style={{ marginBottom: 20 }}>
          The page you tried to open does not exist.
        </p>
      </div>
    </div>
  );
}

function RequireRole({ allowedRoles, children }) {
  const user = getUser();
  if (!user) return <Navigate to="/login" replace />;
  if (!allowedRoles.includes(user.role)) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

function CustomerContextRedirect() {
  const location = useLocation();
  const requestedOrgCode = new URLSearchParams(location.search).get("org");
  const savedOrgCode = getSavedCustomerOrgCode();
  const userOrgCode = getUser()?.orgCode;
  const orgCode = requestedOrgCode || savedOrgCode || userOrgCode;
  if (!orgCode) return <Navigate to={`/recover${location.search}`} replace />;
  return <Navigate
    to={`/org/${encodeURIComponent(orgCode)}/ticket${location.search}`}
    replace
  />;
}

function protectedElement(path, element) {
  if (path === "/admin" || path === "/kiosk" || path.startsWith("/admin/")) {
    return <RequireRole allowedRoles={["ORG_ADMIN"]}>{element}</RequireRole>;
  }
  if (path === "/staff" || path.startsWith("/staff/")) {
    return <RequireRole allowedRoles={["STAFF", "ORG_ADMIN"]}>{element}</RequireRole>;
  }
  if (["/services", "/counters", "/service-routing", "/readiness", "/customers", "/notifications", "/analytics"].includes(path)) {
    return <RequireRole allowedRoles={["ORG_ADMIN"]}>{element}</RequireRole>;
  }
  return element;
}

function AppShell() {
  const location = useLocation();
  const user = getUser();
  const isWorkspaceUser = ["ORG_ADMIN", "STAFF"].includes(user?.role);
  const isPublicFeedbackPath = /^\/org\/[^/]+\/feedback$/.test(location.pathname);
  const isPublicEntry = (PUBLIC_ENTRY_PATHS.has(location.pathname) || isPublicFeedbackPath) && !isWorkspaceUser;
  const routes = (
    <Routes location={location} key={location.pathname}>
      {dev1Routes.map((route) => (
        <Route key={route.path} path={route.path} element={protectedElement(route.path, route.element)} />
      ))}
      {dev2Routes.map((route) => (
        <Route key={route.path} path={route.path} element={protectedElement(route.path, route.element)} />
      ))}
      {dev3Routes.filter((route) =>
        route.path !== "/staff" && !EXPLICIT_VISITOR_PATHS.has(route.path)
      ).map((route) => (
        <Route key={route.path} path={route.path} element={protectedElement(route.path, route.element)} />
      ))}
      {dev4Routes.map((route) => (
        <Route key={route.path} path={route.path} element={protectedElement(route.path, route.element)} />
      ))}
      <Route path="/display" element={<LobbyDisplayTvPage />} />
      <Route path="/join" element={<Navigate to="/" replace />} />
      <Route path="/admin/dashboard" element={<RequireRole allowedRoles={["ORG_ADMIN"]}><AdminDashboardPage /></RequireRole>} />
      <Route path="/admin/services" element={<RequireRole allowedRoles={["ORG_ADMIN"]}>{dev2Routes[0].element}</RequireRole>} />
      <Route path="/admin/counters" element={<RequireRole allowedRoles={["ORG_ADMIN"]}>{dev2Routes[1].element}</RequireRole>} />
      <Route path="/admin/routing" element={<RequireRole allowedRoles={["ORG_ADMIN"]}>{dev2Routes[2].element}</RequireRole>} />
      <Route path="/admin/readiness" element={<RequireRole allowedRoles={["ORG_ADMIN"]}>{dev2Routes[3].element}</RequireRole>} />
      <Route path="/admin/analytics" element={<RequireRole allowedRoles={["ORG_ADMIN"]}>{dev4Routes[3].element}</RequireRole>} />
      <Route path="/admin/customers" element={<RequireRole allowedRoles={["ORG_ADMIN"]}>{dev4Routes[0].element}</RequireRole>} />
      <Route path="/admin/notifications" element={<RequireRole allowedRoles={["ORG_ADMIN"]}>{dev4Routes[1].element}</RequireRole>} />
      <Route path="/admin/feedback" element={<RequireRole allowedRoles={["ORG_ADMIN"]}><AdminFeedbackPage /></RequireRole>} />
      <Route path="/admin/kiosk-qr" element={<RequireRole allowedRoles={["ORG_ADMIN"]}><KioskQrPage /></RequireRole>} />
      <Route path="/admin/reception" element={<RequireRole allowedRoles={["ORG_ADMIN"]}><BookingPage mode="RECEPTION" /></RequireRole>} />
      <Route path="/staff" element={<Navigate to="/staff/desk" replace />} />
      <Route path="/staff/desk" element={<RequireRole allowedRoles={["STAFF", "ORG_ADMIN"]}><StaffConsolePage /></RequireRole>} />
      <Route path="/staff/customers" element={<RequireRole allowedRoles={["STAFF", "ORG_ADMIN"]}><StaffCustomersHistoryPage /></RequireRole>} />
      <Route path="/staff/feedback" element={<RequireRole allowedRoles={["STAFF", "ORG_ADMIN"]}><StaffFeedbackPage /></RequireRole>} />
      <Route path="/staff/walk-in" element={<RequireRole allowedRoles={["STAFF", "ORG_ADMIN"]}><BookingPage mode="WALK_IN" /></RequireRole>} />
      <Route path="/org/:orgCode" element={<BookingPage key="org-book" mode="ONLINE" />} />
      <Route path="/org/:orgCode/book" element={<BookingPage key="org-book-explicit" mode="ONLINE" />} />
      <Route path="/org/:orgCode/ticket" element={<RecoverTicketPage key="org-ticket" mode="CONSOLE" />} />
      <Route path="/org/:orgCode/console" element={<RecoverTicketPage key="org-console-root" mode="CONSOLE" />} />
      <Route path="/org/:orgCode/console/:tokenId" element={<RecoverTicketPage key="org-console-id" mode="CONSOLE" />} />
      <Route path="/org/:orgCode/recover" element={<RecoverTicketPage key="org-recover" mode="RECOVER" />} />
      <Route path="/org/:orgCode/feedback" element={<FeedbackPage />} />
      <Route path="/org/:orgCode/display" element={<LobbyDisplayTvPage key="org-tv" />} />
      <Route path="/recover" element={<RecoverTicketPage key="global-recover" mode="RECOVER" />} />
      <Route path="/ticket" element={<CustomerContextRedirect />} />
      <Route path="/console" element={<CustomerContextRedirect />} />
      <Route path="/admin/*" element={<RequireRole allowedRoles={["ORG_ADMIN"]}><NotFoundPage /></RequireRole>} />
      <Route path="/staff/*" element={<RequireRole allowedRoles={["STAFF", "ORG_ADMIN"]}><NotFoundPage /></RequireRole>} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );

  return (
    <div className={isPublicEntry ? "public-app" : "app-layout"}>
      {isPublicEntry ? <PublicHeader /> : <Navbar />}
      <div className="main-area">
        <main className="page-wrapper">{routes}</main>
        <Footer />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppShell />
      <ToastContainer />
    </BrowserRouter>
  );
}
