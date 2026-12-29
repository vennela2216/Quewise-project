import BookingPage from "./pages/BookingPage.jsx";
import RecoverTicketPage from "./pages/RecoverTicketPage.jsx";
import StaffConsolePage from "./pages/StaffConsolePage.jsx";
import LiveQueueBoardPage from "./pages/LiveQueueBoardPage.jsx";

export default [
  { path: "/booking", element: <BookingPage /> },
  { path: "/recover", element: <RecoverTicketPage /> },
  { path: "/staff", element: <StaffConsolePage /> },
  { path: "/queue", element: <LiveQueueBoardPage /> },
];
