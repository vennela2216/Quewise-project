import { Link } from "react-router-dom";
import { Briefcase, FileCheck2, GitBranch, MonitorSmartphone } from "lucide-react";
import { getUser } from "../../dev1-auth-admin/utils/session.js";

export default function Dev2Subnav({ active }) {
  if (getUser()?.role !== "ORG_ADMIN") return null;
  return (
    <div className="subnav">
      <Link to="/services" className={active === "/services" ? "active" : ""}>
        <Briefcase size={15} /> Services
      </Link>
      <Link to="/counters" className={active === "/counters" ? "active" : ""}>
        <MonitorSmartphone size={15} /> Counters
      </Link>
      <Link to="/service-routing" className={active === "/service-routing" ? "active" : ""}>
        <GitBranch size={15} /> Routing Graph
      </Link>
      <Link to="/readiness" className={active === "/readiness" ? "active" : ""}>
        <FileCheck2 size={15} /> Readiness Checks
      </Link>
    </div>
  );
}
