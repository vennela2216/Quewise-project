import ServicesPage from "./pages/ServicesPage.jsx";
import CountersPage from "./pages/CountersPage.jsx";
import ServiceRoutingPage from "./pages/ServiceRoutingPage.jsx";
import ReadinessPage from "./pages/ReadinessPage.jsx";

export default [
  { path: "/services", element: <ServicesPage /> },
  { path: "/counters", element: <CountersPage /> },
  { path: "/service-routing", element: <ServiceRoutingPage /> },
  { path: "/readiness", element: <ReadinessPage /> },
];
