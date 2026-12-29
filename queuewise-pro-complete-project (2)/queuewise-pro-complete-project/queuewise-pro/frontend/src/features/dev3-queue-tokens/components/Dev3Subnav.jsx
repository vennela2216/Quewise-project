import { Link, useLocation } from "react-router-dom";
import { MonitorPlay, Ticket, Users } from "lucide-react";
import { getUser } from "../../dev1-auth-admin/utils/session.js";

export default function Dev3Subnav({ active }) {
  const { pathname } = useLocation();
  const user = getUser();
  if (pathname.startsWith("/org/") || user?.role !== "STAFF") return null;

  const displayPath = user.orgCode
    ? `/org/${encodeURIComponent(user.orgCode)}/display`
    : "/display";

  return (
    <div className="subnav">
      <Link to="/staff/desk" className={active === "/staff" ? "active" : ""}>
        <Users size={15} /> My Counter Desk
      </Link>
      <Link to="/staff/walk-in" className={active === "/booking" ? "active" : ""}>
        <Ticket size={15} /> Walk-In Kiosk
      </Link>
      <Link to={displayPath} className={active === "/queue" ? "active" : ""}>
        <MonitorPlay size={15} /> Lobby TV
      </Link>
    </div>
  );
}
