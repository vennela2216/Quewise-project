import { Link } from "react-router-dom";
import { BarChart3, Bell, MessageSquare, Users } from "lucide-react";
import { getUser } from "../../dev1-auth-admin/utils/session.js";

export default function Dev4Subnav({ active }) {
  if (getUser()?.role !== "ORG_ADMIN") return null;
  return (
    <div className="subnav">
      <Link to="/customers" className={active === "/customers" ? "active" : ""}>
        <Users size={15} /> Customers
      </Link>
      <Link to="/notifications" className={active === "/notifications" ? "active" : ""}>
        <Bell size={15} /> Notifications
      </Link>
      <Link to="/feedback" className={active === "/feedback" ? "active" : ""}>
        <MessageSquare size={15} /> Feedback
      </Link>
      <Link to="/analytics" className={active === "/analytics" ? "active" : ""}>
        <BarChart3 size={15} /> Analytics
      </Link>
    </div>
  );
}
