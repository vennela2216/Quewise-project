import CustomersPage from "./pages/CustomersPage.jsx";
import NotificationsPage from "./pages/NotificationsPage.jsx";
import FeedbackPage from "./pages/FeedbackPage.jsx";
import AnalyticsPage from "./pages/AnalyticsPage.jsx";

export default [
  { path: "/customers", element: <CustomersPage /> },
  { path: "/notifications", element: <NotificationsPage /> },
  { path: "/feedback", element: <FeedbackPage /> },
  { path: "/analytics", element: <AnalyticsPage /> },
];
