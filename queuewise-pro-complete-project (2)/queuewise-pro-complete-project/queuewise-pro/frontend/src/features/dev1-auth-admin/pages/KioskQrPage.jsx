import { useState, useEffect } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Maximize2, RefreshCw } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { tenantBranchApi } from "../api/tenantBranchApi.js";
import { getUser } from "../utils/session.js";
import { getErrorMessage } from "../../../shared/api/httpClient.js";

export default function KioskQrPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const user = getUser();

  const [orgCode, setOrgCode] = useState("ORG");
  const [tenantName, setTenantName] = useState("QueueWise Pro");
  const [branches, setBranches] = useState([]);
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [qrToken, setQrToken] = useState("");
  const [error, setError] = useState("");

  async function loadQrForBranch(branchId) {
    if (!branchId) return;
    setError("");
    try {
      const data = await tenantBranchApi.getBranchQr(branchId);
      setQrToken(data.qrToken);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  useEffect(() => {
    if (!user) { navigate("/login"); return; }
    async function init() {
      try {
        const [allTenants, branchList] = await Promise.all([
          tenantBranchApi.getTenants(),
          tenantBranchApi.getBranchesByTenant(user.tenantId),
        ]);
        const myTenant = allTenants.find((t) => t.id === user.tenantId);
        if (myTenant) { setOrgCode(myTenant.orgCode); setTenantName(myTenant.name); }
        setBranches(branchList);
        const defaultBranch = searchParams.get("branchId") || (user.branchId ? String(user.branchId) : "") || (branchList[0] ? String(branchList[0].id) : "");
        setSelectedBranchId(defaultBranch);
      } catch (err) {
        setError(getErrorMessage(err));
      }
    }
    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedBranchId) return;
    loadQrForBranch(selectedBranchId);
    const timer = setInterval(() => loadQrForBranch(selectedBranchId), 30000);
    return () => clearInterval(timer);
  }, [selectedBranchId]);

  function handleFullscreen() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
    else document.exitFullscreen().catch(() => {});
  }

  if (!user) return null;
  const joinUrl = qrToken
    ? `${window.location.origin}/org/${encodeURIComponent(orgCode)}?branchId=${selectedBranchId}&qr=${encodeURIComponent(qrToken)}`
    : "";

  return (
    <div className="container">
      <div className="card text-center" style={{ maxWidth: 500, margin: "28px auto" }}>
        <span className="badge badge-green">ROTATING 5-MIN LOBBY QR</span>
        <h2 className="page-title" style={{ fontSize: 24, marginTop: 10 }}>{tenantName}</h2>
        <p className="muted-text" style={{ marginTop: 0 }}>Scan to join the digital queue or check in upon arrival.</p>

        <div className="form-group" style={{ maxWidth: 320, margin: "16px auto" }}>
          <label htmlFor="kioskBranch">Active Location</label>
          <select id="kioskBranch" className="form-control" value={selectedBranchId} onChange={(e) => setSelectedBranchId(e.target.value)}>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.code})</option>)}
          </select>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <div style={{ display: "inline-block", padding: 18, background: "#fff", border: "2px solid #e2e8f0", borderRadius: 16, margin: "12px 0 18px" }}>
          {joinUrl ? <QRCodeSVG value={joinUrl} size={230} /> : <p className="muted-text">Loading QR...</p>}
        </div>

        {joinUrl && <div className="mono-box" style={{ marginBottom: 14 }}>{joinUrl}</div>}

        <p className="muted-text" style={{ fontSize: 12.5 }}>Automatically refreshes every 30 seconds.</p>
        <div className="btn-row" style={{ justifyContent: "center" }}>
          <button type="button" className="btn btn-primary" onClick={() => loadQrForBranch(selectedBranchId)}>
            <RefreshCw size={15} /> Refresh QR
          </button>
          <button type="button" className="btn btn-outline" onClick={handleFullscreen}>
            <Maximize2 size={15} /> Full Screen
          </button>
          {user.role === "ORG_ADMIN" && <Link to="/admin/dashboard" className="btn btn-dark">Back to Admin</Link>}
        </div>
      </div>
    </div>
  );
}
