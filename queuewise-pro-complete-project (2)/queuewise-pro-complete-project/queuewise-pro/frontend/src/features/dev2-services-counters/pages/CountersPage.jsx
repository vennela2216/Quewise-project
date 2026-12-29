import { useState, useEffect } from "react";
import { Plus, Trash2 } from "lucide-react";
import { counterApi } from "../api/counterApi.js";
import { serviceApi } from "../api/serviceApi.js";
import { authApi } from "../../dev1-auth-admin/api/authApi.js";
import { tenantBranchApi } from "../../dev1-auth-admin/api/tenantBranchApi.js";
import { getUser } from "../../dev1-auth-admin/utils/session.js";
import { getErrorMessage } from "../../../shared/api/httpClient.js";
import { publishCatalogRefresh, subscribeCatalogRefresh } from "../../../shared/utils/catalogRefresh.js";
import useActionStatus from "../../../shared/hooks/useActionStatus.js";
import { v2Api } from "../../../shared/api/v2Api.js";
import StatusBadge from "../../../shared/components/StatusBadge.jsx";
import { validateForm } from "../../../shared/utils/formValidation.js";

export default function CountersPage() {
  const user = getUser();
  const tenantId = user?.tenantId || 1;

  const [branches, setBranches] = useState([]);
  const [services, setServices] = useState([]);
  const [staff, setStaff] = useState([]);
  const [counters, setCounters] = useState([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useActionStatus();
  const [form, setForm] = useState({
    branchId: "1",
    serviceId: "1",
    assignedStaffId: "",
    counterCode: "",
    counterLabel: "",
    status: "OPEN",
    isWheelchairAccessible: false,
    isExpressLane: false,
  });

  async function loadData() {
    setError("");
    try {
      const [branchList, serviceList, staffList, counterList] = await Promise.all([
        tenantBranchApi.getBranchesByTenant(tenantId).catch(() => []),
        serviceApi.fetchAll().catch(() => []),
        authApi.getUsersByTenant(tenantId).catch(() => []),
        counterApi.fetchAll(),
      ]);
      setBranches(Array.isArray(branchList) ? branchList : []);
      const tenantServices = Array.isArray(serviceList) ? serviceList.filter((item) => item.tenantId === tenantId) : [];
      setServices(tenantServices);
      setStaff(Array.isArray(staffList) ? staffList : []);
      setCounters(Array.isArray(counterList) ? counterList.filter((item) => item.tenantId === tenantId) : []);
      if (branchList.length > 0 && !branchList.some((b) => String(b.id) === String(form.branchId))) {
        setForm((prev) => ({ ...prev, branchId: String(branchList[0].id) }));
      }
      if (serviceList.length > 0 && !serviceList.some((s) => String(s.id) === String(form.serviceId))) {
        setForm((prev) => ({ ...prev, serviceId: String(serviceList[0].id) }));
      }
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  useEffect(() => {
    loadData();
    const unsubscribe = subscribeCatalogRefresh((catalog) => {
      if (catalog === "services" || catalog === "counters") loadData();
    });
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!validateForm(e, setError)) return;
    setError(""); setSuccess("");
    try {
      await counterApi.create({
        tenantId,
        branchId: Number(form.branchId) || 1,
        serviceId: Number(form.serviceId) || 1,
        assignedStaffId: form.assignedStaffId ? Number(form.assignedStaffId) : null,
        counterCode: form.counterCode.trim().toUpperCase(),
        counterLabel: form.counterLabel.trim() || form.counterCode.trim().toUpperCase(),
        status: form.status,
        isWheelchairAccessible: form.isWheelchairAccessible,
        isExpressLane: form.isExpressLane,
      });
      setForm((prev) => ({ ...prev, counterCode: "", counterLabel: "", isWheelchairAccessible: false, isExpressLane: false }));
      setSuccess(`Counter ${form.counterLabel.trim() || form.counterCode.trim().toUpperCase()} added to rotation.`);
      await loadData();
      publishCatalogRefresh("counters");
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleStatusChange(counter, newStatus) {
    setError(""); setSuccess("");
    try {
      const updated = await v2Api.changeCounterBreak(counter.id, newStatus, tenantId);
      setSuccess(`${counter.counterCode} status set to ${updated.status}.`);
      await loadData();
      publishCatalogRefresh("counters");
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleDelete(counter) {
    if (!window.confirm(`Delete counter ${counter.counterCode}?`)) return;
    setError(""); setSuccess("");
    try {
      await counterApi.remove(counter.id);
      setSuccess(`Deleted counter ${counter.counterCode}.`);
      await loadData();
      publishCatalogRefresh("counters");
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <span className="badge badge-indigo">COUNTER MANAGEMENT</span>
          <h1 className="page-title">Service Counters &amp; Desks</h1>
          <p className="page-subtitle">Assign services, staff, accessibility flags, and live desk statuses.</p>
        </div>
      </div>


      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="card">
        <div className="card-header">
          <h2 className="card-title"><Plus size={18} /> Add Counter</h2>
        </div>
        <form noValidate onSubmit={handleSubmit} className="grid-3">
          <div className="form-group">
            <label>Branch</label>
            {branches.length > 0 ? (
              <select className="form-control" value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })} required>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            ) : (
              <input className="form-control" type="number" min="1" value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })} required />
            )}
          </div>
          <div className="form-group">
            <label>Service</label>
            {services.length > 0 ? (
              <select className="form-control" value={form.serviceId} onChange={(e) => setForm({ ...form, serviceId: e.target.value })} required>
                {services.map((s) => <option key={s.id} value={s.id}>{s.serviceName} ({s.serviceCode})</option>)}
              </select>
            ) : (
              <input className="form-control" type="number" min="1" value={form.serviceId} onChange={(e) => setForm({ ...form, serviceId: e.target.value })} required />
            )}
          </div>
          <div className="form-group">
            <label>Assigned Staff</label>
            <select className="form-control" value={form.assignedStaffId} onChange={(e) => setForm({ ...form, assignedStaffId: e.target.value })}>
              <option value="">Unassigned</option>
              {staff.map((u) => <option key={u.id} value={u.id}>{u.fullName} ({u.role})</option>)}
            </select>
          </div>
          <div className="form-group">
            <label>Counter Code</label>
            <input className="form-control" placeholder="e.g. C-05" minLength="1" maxLength="24" pattern="[A-Za-z0-9-]{1,24}" title="Use 1-24 letters, numbers, or hyphens." value={form.counterCode} onChange={(e) => setForm({ ...form, counterCode: e.target.value })} required />
          </div>
          <div className="form-group">
            <label>Counter Label</label>
            <input className="form-control" placeholder="e.g. OPD Desk 5" minLength="2" maxLength="80" value={form.counterLabel} onChange={(e) => setForm({ ...form, counterLabel: e.target.value })} required />
          </div>
          <div className="form-group">
            <label>Initial Status</label>
            <select className="form-control" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="OPEN">OPEN</option>
              <option value="DRAINING">DRAINING</option>
              <option value="PAUSED">PAUSED</option>
              <option value="CLOSED">CLOSED</option>
            </select>
          </div>
          <div className="form-span-2">
            <label className="checkbox-row" style={{ marginTop: 6 }}>
              <input type="checkbox" checked={form.isWheelchairAccessible} onChange={(e) => setForm({ ...form, isWheelchairAccessible: e.target.checked })} />
              Wheelchair Accessible Desk
            </label>
            <label className="checkbox-row" style={{ marginTop: 6, marginLeft: 18 }}>
              <input type="checkbox" checked={form.isExpressLane} onChange={(e) => setForm({ ...form, isExpressLane: e.target.checked })} />
              Express Lane
            </label>
          </div>
          <div>
            <button type="submit" className="btn btn-primary btn-full"><Plus size={16} /> Add Counter</button>
          </div>
        </form>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Configured Counters ({counters.length})</h2>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>ID</th><th>Code</th><th>Label</th><th>Service ID</th><th>Staff ID</th><th>Accessible</th><th>Express</th><th>Status</th><th>Update Status / Delete</th></tr>
            </thead>
            <tbody>
              {counters.length === 0 ? (
                <tr><td colSpan="9" className="text-center muted-text">No counters configured yet.</td></tr>
              ) : counters.map((c) => (
                <tr key={c.id}>
                  <td>{c.id}</td>
                  <td><span className="badge badge-blue">{c.counterCode}</span></td>
                  <td><strong>{c.counterLabel}</strong></td>
                  <td>{c.serviceId}</td>
                  <td>{c.assignedStaffId ?? "—"}</td>
                  <td>{c.isWheelchairAccessible ? "Yes" : "No"}</td>
                  <td>{c.isExpressLane ? "Yes" : "No"}</td>
                  <td><StatusBadge status={c.status} /></td>
                  <td>
                    <div className="actions-cell">
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => handleStatusChange(c, c.status === "OPEN" ? "DRAINING" : c.status === "DRAINING" ? "PAUSED" : "OPEN")}
                        disabled={c.status === "CLOSED"}
                      >
                        {c.status === "OPEN" ? "Start Break" : c.status === "DRAINING" ? "Pause After Current" : "Reopen"}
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
