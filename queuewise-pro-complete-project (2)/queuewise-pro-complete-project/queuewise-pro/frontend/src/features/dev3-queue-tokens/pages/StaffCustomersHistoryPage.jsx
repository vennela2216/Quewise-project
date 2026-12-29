import { useEffect, useMemo, useState } from "react";
import { RefreshCw, Search, Users } from "lucide-react";
import StatusBadge from "../../../shared/components/StatusBadge.jsx";
import { getErrorMessage } from "../../../shared/api/httpClient.js";
import { customerApi } from "../../dev4-analytics-feedback/api/customerApi.js";
import { getUser } from "../../dev1-auth-admin/utils/session.js";

function localDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function displayStatus(status) {
  return String(status || "UNKNOWN").toUpperCase().replaceAll("_", " ");
}

export default function StaffCustomersHistoryPage() {
  const user = getUser();
  const [visits, setVisits] = useState([]);
  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function loadVisits() {
    setLoading(true);
    setError("");
    try {
      const data = await customerApi.fetchVisitHistory(user?.role === "STAFF" ? user.branchId : undefined);
      setVisits(Array.isArray(data) ? data : []);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadVisits();
  }, []);

  const summary = useMemo(() => {
    const visitCounts = new Map();
    visits.forEach((visit) => visitCounts.set(visit.customerId, (visitCounts.get(visit.customerId) || 0) + 1));
    return {
      visitors: visitCounts.size,
      completed: visits.filter((visit) => visit.status === "COMPLETED").length,
      repeat: [...visitCounts.values()].filter((count) => count > 1).length,
    };
  }, [visits]);

  const filteredVisits = useMemo(() => {
    const now = new Date();
    const today = localDate(now);
    const yesterdayDate = new Date(now);
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yesterday = localDate(yesterdayDate);
    const weekStart = new Date(now);
    weekStart.setDate(weekStart.getDate() - 6);
    const query = search.trim().toLowerCase();
    return visits.filter((visit) => {
      const issuedAt = new Date(visit.issuedAt);
      const date = localDate(issuedAt);
      const matchesDate = dateFilter === "ALL"
        || (dateFilter === "TODAY" && date === today)
        || (dateFilter === "YESTERDAY" && date === yesterday)
        || (dateFilter === "LAST_7_DAYS" && issuedAt >= new Date(`${localDate(weekStart)}T00:00:00`));
      const matchesStatus = statusFilter === "ALL" || visit.status === statusFilter;
      const haystack = [
        visit.customerName,
        visit.phone,
        visit.email,
        visit.tokenNumber,
      ].join(" ").toLowerCase();
      return matchesDate && matchesStatus && (!query || haystack.includes(query));
    });
  }, [visits, search, dateFilter, statusFilter]);

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <span className="badge badge-purple">VISITOR RECORDS</span>
          <h1 className="page-title">Customer History</h1>
          <p className="page-subtitle">Branch and tenant visit history, including completed and upcoming tokens.</p>
        </div>
        <button type="button" className="btn btn-outline" onClick={loadVisits} disabled={loading}>
          <RefreshCw size={15} /> {loading ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <section className="grid-3" aria-label="Customer history summary">
        <div className="card"><span className="muted-text">Total Visitors</span><h2>{summary.visitors}</h2></div>
        <div className="card"><span className="muted-text">Completed Visits</span><h2>{summary.completed}</h2></div>
        <div className="card"><span className="muted-text">Repeat Visitors</span><h2>{summary.repeat}</h2></div>
      </section>

      <section className="card">
        <div className="grid-3">
          <div className="form-group">
            <label htmlFor="customerHistorySearch"><Search size={14} /> Search visitors</label>
            <input id="customerHistorySearch" className="form-control" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, phone, email, or token" />
          </div>
          <div className="form-group">
            <label htmlFor="customerHistoryDate">Visit date</label>
            <select id="customerHistoryDate" className="form-control" value={dateFilter} onChange={(event) => setDateFilter(event.target.value)}>
              <option value="ALL">All</option>
              <option value="TODAY">Today</option>
              <option value="YESTERDAY">Yesterday</option>
              <option value="LAST_7_DAYS">Last 7 Days</option>
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="customerHistoryStatus">Status</label>
            <select id="customerHistoryStatus" className="form-control" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="ALL">All statuses</option>
              {["COMPLETED", "READY", "BOOKED", "CANCELLED", "NO_SHOW"].map((status) => (
                <option key={status} value={status}>{displayStatus(status)}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Customer</th><th>Phone</th><th>Email</th><th>Token</th><th>Service</th>
                <th>Channel</th><th>Priority</th><th>Visit Date &amp; Time</th>
                <th>Called / Completed</th><th>Duration</th><th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredVisits.length === 0 ? (
                <tr><td colSpan="11" className="text-center muted-text"><Users size={18} /> No visits match these filters.</td></tr>
              ) : filteredVisits.map((visit) => (
                <tr key={visit.tokenId}>
                  <td><strong>{visit.customerName || "—"}</strong></td>
                  <td>{visit.phone || "—"}</td>
                  <td>{visit.email || "—"}</td>
                  <td>{visit.tokenNumber}</td>
                  <td>{visit.serviceName} <small className="muted-text">{visit.serviceCode || ""}</small></td>
                  <td>{visit.source}</td>
                  <td>{displayStatus(visit.priorityTier)}</td>
                  <td>{visit.issuedAt ? new Date(visit.issuedAt).toLocaleString() : "—"}</td>
                  <td>
                    <div>{visit.calledAt ? `Called ${new Date(visit.calledAt).toLocaleTimeString()}` : "—"}</div>
                    <div>{visit.completedAt ? `Completed ${new Date(visit.completedAt).toLocaleTimeString()}` : "—"}</div>
                  </td>
                  <td>{visit.durationMinutes == null ? "—" : `${visit.durationMinutes} min`}</td>
                  <td><StatusBadge status={visit.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
