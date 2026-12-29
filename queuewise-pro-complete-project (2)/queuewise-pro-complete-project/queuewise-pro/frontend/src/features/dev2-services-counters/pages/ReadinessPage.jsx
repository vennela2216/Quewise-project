import { useState, useEffect } from "react";
import { CheckCircle2, Plus, RefreshCw, Trash2 } from "lucide-react";
import { readinessApi } from "../api/readinessApi.js";
import { serviceApi } from "../api/serviceApi.js";
import { getUser } from "../../dev1-auth-admin/utils/session.js";
import { getErrorMessage } from "../../../shared/api/httpClient.js";
import useActionStatus from "../../../shared/hooks/useActionStatus.js";
import StatusBadge from "../../../shared/components/StatusBadge.jsx";

export default function ReadinessPage() {
  const user = getUser();
  const tenantId = user?.tenantId || 1;

  const [checks, setChecks] = useState([]);
  const [services, setServices] = useState([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useActionStatus();
  const [form, setForm] = useState({
    tokenId: "",
    serviceId: "1",
    documentName: "",
    isRequired: true,
    remarks: "",
  });

  async function loadData() {
    setError("");
    try {
      const [checkList, srvList] = await Promise.all([
        readinessApi.fetchAll(),
        serviceApi.fetchAll().catch(() => []),
      ]);
      setChecks(Array.isArray(checkList) ? checkList : []);
      setServices(Array.isArray(srvList) ? srvList : []);
      if (srvList.length > 0 && !srvList.some((s) => String(s.id) === String(form.serviceId))) {
        setForm((prev) => ({ ...prev, serviceId: String(srvList[0].id) }));
      }
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(""); setSuccess("");
    try {
      await readinessApi.create({
        tenantId,
        tokenId: Number(form.tokenId),
        serviceId: Number(form.serviceId),
        documentName: form.documentName.trim(),
        isRequired: form.isRequired,
        isVerified: false,
        verifiedByUserId: user?.id || null,
        remarks: form.remarks.trim() || null,
      });
      setForm((prev) => ({ ...prev, tokenId: "", documentName: "", remarks: "" }));
      setSuccess("Readiness check added.");
      await loadData();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleVerify(check) {
    setError(""); setSuccess("");
    try {
      await readinessApi.update(check.id, {
        isVerified: !check.isVerified,
        verifiedByUserId: user?.id || null,
      });
      setSuccess(`Updated verification status for "${check.documentName}".`);
      await loadData();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleDelete(check) {
    setError(""); setSuccess("");
    try {
      await readinessApi.remove(check.id);
      setSuccess("Readiness check deleted.");
      await loadData();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <span className="badge badge-indigo">DOCUMENT GATEKEEPER</span>
          <h1 className="page-title">Document Readiness Checks</h1>
          <p className="page-subtitle">Verify required visitor documents before calling tokens to the desk.</p>
        </div>
        <button type="button" className="btn btn-outline" onClick={loadData}>
          <RefreshCw size={15} /> Refresh
        </button>
      </div>


      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="card">
        <div className="card-header">
          <h2 className="card-title"><Plus size={18} /> Add Document Check</h2>
        </div>
        <form onSubmit={handleSubmit} className="grid-4">
          <div className="form-group">
            <label>Token ID</label>
            <input className="form-control" type="number" min="1" placeholder="e.g. 4" value={form.tokenId} onChange={(e) => setForm({ ...form, tokenId: e.target.value })} required />
          </div>
          <div className="form-group">
            <label>Service</label>
            <select className="form-control" value={form.serviceId} onChange={(e) => setForm({ ...form, serviceId: e.target.value })}>
              {services.map((s) => <option key={s.id} value={s.id}>{s.serviceName}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label>Document Name</label>
            <input className="form-control" placeholder="e.g. Government ID" value={form.documentName} onChange={(e) => setForm({ ...form, documentName: e.target.value })} required />
          </div>
          <div className="form-group">
            <label>Remarks / Guidance</label>
            <input className="form-control" placeholder="e.g. Bring original slip" value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} />
          </div>
          <div className="form-span-3">
            <label className="checkbox-row" style={{ marginTop: 0 }}>
              <input type="checkbox" checked={form.isRequired} onChange={(e) => setForm({ ...form, isRequired: e.target.checked })} />
              Mandatory Document
            </label>
          </div>
          <div>
            <button type="submit" className="btn btn-primary btn-full"><Plus size={16} /> Add Check</button>
          </div>
        </form>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Verification Queue ({checks.length})</h2>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>ID</th><th>Token ID</th><th>Document</th><th>Required</th><th>Status</th><th>Remarks</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {checks.length === 0 ? (
                <tr><td colSpan="7" className="text-center muted-text">No readiness checks found.</td></tr>
              ) : checks.map((c) => (
                <tr key={c.id}>
                  <td>{c.id}</td>
                  <td><strong>#{c.tokenId}</strong></td>
                  <td>{c.documentName}</td>
                  <td>{c.isRequired ? "Yes" : "Optional"}</td>
                  <td><StatusBadge status={c.readinessStatus || (c.isVerified ? "VERIFIED" : "PENDING")} /></td>
                  <td>{c.guidanceText || c.remarks || "—"}</td>
                  <td>
                    <div className="actions-cell">
                      <button type="button" className={c.isVerified ? "btn btn-outline btn-sm" : "btn btn-success btn-sm"} onClick={() => handleVerify(c)}>
                        <CheckCircle2 size={13} /> {c.isVerified ? "Unverify" : "Verify"}
                      </button>
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDelete(c)}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
