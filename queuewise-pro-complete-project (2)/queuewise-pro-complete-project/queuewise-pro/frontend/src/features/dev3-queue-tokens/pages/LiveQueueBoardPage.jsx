import { useState, useEffect } from "react";
import { RefreshCw } from "lucide-react";
import { queueApi } from "../api/queueApi.js";
import { tenantBranchApi } from "../../dev1-auth-admin/api/tenantBranchApi.js";
import { getUser } from "../../dev1-auth-admin/utils/session.js";
import { getErrorMessage } from "../../../shared/api/httpClient.js";
import StatusBadge from "../../../shared/components/StatusBadge.jsx";
import { useParams } from "react-router-dom";

export default function LiveQueueBoardPage() {
  const user = getUser();
  const { orgCode: routeOrgCode } = useParams();

  const [tenantId, setTenantId] = useState(user?.tenantId || 0);
  const [branches, setBranches] = useState([]);
  const [branchId, setBranchId] = useState(String(user?.branchId || ""));
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [queueData, setQueueData] = useState({ totalTokens: 0, booked: 0, ready: 0, called: 0, inService: 0, completed: 0, tokens: [] });
  const [lastUpdated, setLastUpdated] = useState("");
  const [error, setError] = useState("");

  async function loadLive() {
    if (!tenantId || !branchId) return;
    setError("");
    try {
      const data = await queueApi.getLiveQueue(branchId, tenantId);
      setQueueData(data);
      setLastUpdated(new Date().toLocaleTimeString());
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  useEffect(() => {
    let active = true;
    async function loadBranches() {
      try {
        let resolvedTenantId = user?.tenantId || 1;
        if (routeOrgCode) {
          const tenants = await tenantBranchApi.getTenants();
          const tenant = tenants.find((item) => item.orgCode?.toUpperCase() === routeOrgCode.toUpperCase());
          if (!tenant) {
            if (active) setError(`No organization found with code "${routeOrgCode}".`);
            return;
          }
          resolvedTenantId = tenant.id;
        }
        const list = await tenantBranchApi.getBranchesByTenant(resolvedTenantId);
        if (!active) return;
        const activeBranches = Array.isArray(list)
          ? list.filter((branch) => branch.isActive !== false)
          : [];
        setTenantId(resolvedTenantId);
        setBranches(activeBranches);
        const selectedBranch = !routeOrgCode && activeBranches.some((branch) =>
          String(branch.id) === String(user?.branchId)
        ) ? user.branchId : activeBranches[0]?.id;
        setBranchId(selectedBranch == null ? "" : String(selectedBranch));
      } catch (requestError) {
        if (active) setError(getErrorMessage(requestError));
      }
    }
    loadBranches();
    return () => { active = false; };
  }, [routeOrgCode, user?.tenantId, user?.branchId]);

  useEffect(() => {
    loadLive();
    const id = setInterval(loadLive, 2500);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchId, tenantId]);

  const nowServing = (queueData.tokens || []).filter((t) => t.status === "CALLED" || t.status === "IN_SERVICE");
  const filteredTokens = statusFilter === "ALL"
    ? (queueData.tokens || [])
    : (queueData.tokens || []).filter((t) => t.status === statusFilter);

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <span className="badge badge-green">LIVE • AUTO-REFRESH 2.5s</span>
          <h1 className="page-title">Live Queue Board</h1>
          <p className="page-subtitle">Real-time view of waiting, called, and completed tokens {lastUpdated ? `• Updated ${lastUpdated}` : ""}</p>
        </div>
        <div className="btn-row">
          {branches.length > 0 && (
            <select className="form-control" style={{ width: "auto" }} value={branchId} onChange={(e) => setBranchId(e.target.value)}>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          )}
          <button type="button" className="btn btn-outline" onClick={loadLive}><RefreshCw size={15} /> Refresh</button>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="stats-grid">
        <div className="stat-card"><div className="stat-label">Total</div><div className="stat-value">{queueData.totalTokens}</div></div>
        <div className="stat-card stat-warning"><div className="stat-label">Booked</div><div className="stat-value">{queueData.booked}</div></div>
        <div className="stat-card stat-success"><div className="stat-label">Ready</div><div className="stat-value">{queueData.ready}</div></div>
        <div className="stat-card stat-cyan"><div className="stat-label">Called</div><div className="stat-value">{queueData.called}</div></div>
        <div className="stat-card stat-indigo"><div className="stat-label">In Service</div><div className="stat-value">{queueData.inService}</div></div>
        <div className="stat-card stat-success"><div className="stat-label">Completed</div><div className="stat-value">{queueData.completed}</div></div>
      </div>

      <div className="card">
        <div className="card-header"><h2 className="card-title">Now Serving</h2></div>
        {nowServing.length === 0 ? (
          <p className="muted-text text-center" style={{ padding: "18px 0", margin: 0 }}>No tokens currently called or in service.</p>
        ) : (
          <div className="serving-grid">
            {nowServing.map((t) => (
              <div key={t.id} className="serving-card">
                <div className="muted-text" style={{ fontSize: 12, fontWeight: 700 }}>COUNTER {t.counterId ?? "—"}</div>
                <h3>{t.tokenNumber}</h3>
                <StatusBadge status={t.status} />
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Queue Details ({filteredTokens.length})</h2>
          <select className="form-control" style={{ width: "auto" }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="ALL">All Statuses</option>
            <option value="BOOKED">Booked</option>
            <option value="READY">Ready</option>
            <option value="CALLED">Called</option>
            <option value="IN_SERVICE">In Service</option>
            <option value="COMPLETED">Completed</option>
            <option value="HOLD_DOCS">Hold Docs</option>
            <option value="NO_SHOW_GRACE">No-Show Grace</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Token</th><th>Service</th><th>Status</th><th>Priority</th><th>Source</th><th>Counter</th><th>Issued At</th></tr>
            </thead>
            <tbody>
              {filteredTokens.length === 0 ? (
                <tr><td colSpan="7" className="text-center muted-text">No tokens match this filter.</td></tr>
              ) : filteredTokens.map((t) => (
                <tr key={t.id}>
                  <td><strong style={{ color: "#2563eb" }}>{t.tokenNumber}</strong></td>
                  <td>#{t.serviceId}</td>
                  <td><StatusBadge status={t.status} /></td>
                  <td><StatusBadge status={t.priorityTier} /></td>
                  <td><StatusBadge status={t.source} /></td>
                  <td>{t.counterId ?? "—"}</td>
                  <td>{t.issuedAt ? new Date(t.issuedAt).toLocaleString() : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
