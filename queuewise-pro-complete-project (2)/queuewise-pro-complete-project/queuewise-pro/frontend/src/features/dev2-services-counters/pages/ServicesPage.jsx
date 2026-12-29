import { useState, useEffect } from "react";
import { Plus, Trash2 } from "lucide-react";
import { serviceApi } from "../api/serviceApi.js";
import { tenantBranchApi } from "../../dev1-auth-admin/api/tenantBranchApi.js";
import { getUser } from "../../dev1-auth-admin/utils/session.js";
import { getErrorMessage } from "../../../shared/api/httpClient.js";
import { publishCatalogRefresh, subscribeCatalogRefresh } from "../../../shared/utils/catalogRefresh.js";
import useActionStatus from "../../../shared/hooks/useActionStatus.js";
import StatusBadge from "../../../shared/components/StatusBadge.jsx";
import { validateForm } from "../../../shared/utils/formValidation.js";

export default function ServicesPage() {
  const user = getUser();
  const tenantId = user?.tenantId || 1;

  const [branches, setBranches] = useState([]);
  const [services, setServices] = useState([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useActionStatus();
  const [editingServiceId, setEditingServiceId] = useState(null);
  const [form, setForm] = useState({
    branchId: "1",
    serviceCode: "",
    serviceName: "",
    description: "",
    avgServiceMins: 8,
    dailyCapacity: 500,
    walkinReservePct: 20,
    requiredDocs: "",
    optionalDocs: "",
    openAllTime: true,
    serviceOpenTime: "",
    serviceCloseTime: "",
    onlineBookingOpenTime: "",
    onlineBookingCloseTime: "",
    isActive: true,
  });

  async function loadData() {
    setError("");
    try {
      const [branchList, serviceList] = await Promise.all([
        tenantBranchApi.getBranchesByTenant(tenantId).catch(() => []),
        serviceApi.fetchAll(),
      ]);
      setBranches(Array.isArray(branchList) ? branchList : []);
      setServices(Array.isArray(serviceList) ? serviceList.filter((service) => service.tenantId === tenantId) : []);
      if (branchList.length > 0 && !branchList.some((b) => String(b.id) === String(form.branchId))) {
        setForm((prev) => ({ ...prev, branchId: String(branchList[0].id) }));
      }
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  useEffect(() => {
    loadData();
    const unsubscribe = subscribeCatalogRefresh((catalog) => {
      if (catalog === "services") loadData();
    });
    const timer = window.setInterval(async () => {
      try {
        const serviceList = await serviceApi.fetchAll();
        setServices(Array.isArray(serviceList) ? serviceList.filter((service) => service.tenantId === tenantId) : []);
      } catch (requestError) {
        setError(getErrorMessage(requestError));
      }
    }, 2500);
    return () => {
      window.clearInterval(timer);
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!validateForm(e, setError)) return;
    setError(""); setSuccess("");
    try {
      const payload = {
        tenantId,
        branchId: Number(form.branchId) || 1,
        serviceCode: form.serviceCode.trim().toUpperCase(),
        serviceName: form.serviceName.trim(),
        description: form.description.trim() || null,
        avgServiceMins: Number(form.avgServiceMins),
        ...(user?.role === "ORG_ADMIN" ? { dailyCapacity: Number(form.dailyCapacity) } : {}),
        walkinReservePct: Number(form.walkinReservePct) || 0,
        requiredDocs: form.requiredDocs.trim() || null,
        optionalDocs: form.optionalDocs.trim() || null,
        openAllTime: form.openAllTime,
        serviceOpenTime: form.openAllTime ? null : form.serviceOpenTime || null,
        serviceCloseTime: form.openAllTime ? null : form.serviceCloseTime || null,
        onlineBookingOpenTime: form.openAllTime ? null : form.onlineBookingOpenTime || null,
        onlineBookingCloseTime: form.openAllTime ? null : form.onlineBookingCloseTime || null,
        isActive: form.isActive,
      };
      if (editingServiceId) {
        await serviceApi.update(editingServiceId, payload);
      } else {
        await serviceApi.create(payload);
      }
      setForm((prev) => ({
        ...prev,
        serviceCode: "",
        serviceName: "",
        description: "",
        avgServiceMins: 8,
        dailyCapacity: 500,
        walkinReservePct: 20,
        requiredDocs: "",
        optionalDocs: "",
        openAllTime: true,
        serviceOpenTime: "",
        serviceCloseTime: "",
        onlineBookingOpenTime: "",
        onlineBookingCloseTime: "",
      }));
      setSuccess(`Service '${form.serviceName.trim()}' (${form.serviceCode.trim().toUpperCase()}) saved.`);
      setEditingServiceId(null);
      await loadData();
      publishCatalogRefresh("services");
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  function handleEdit(service) {
    setEditingServiceId(service.id);
    setForm({
      branchId: String(service.branchId),
      serviceCode: service.serviceCode || "",
      serviceName: service.serviceName || "",
      description: service.description || "",
      avgServiceMins: service.avgServiceMins || 8,
      dailyCapacity: service.dailyCapacity || 500,
      walkinReservePct: service.walkinReservePct ?? 20,
      requiredDocs: service.requiredDocs || "",
      optionalDocs: service.optionalDocs || "",
      openAllTime: service.openAllTime !== false,
      serviceOpenTime: service.serviceOpenTime?.slice(0, 5) || "",
      serviceCloseTime: service.serviceCloseTime?.slice(0, 5) || "",
      onlineBookingOpenTime: service.onlineBookingOpenTime?.slice(0, 5) || "",
      onlineBookingCloseTime: service.onlineBookingCloseTime?.slice(0, 5) || "",
      isActive: service.isActive !== false,
    });
  }

  function cancelEdit() {
    setEditingServiceId(null);
    setForm((prev) => ({
      ...prev,
      serviceCode: "",
      serviceName: "",
      description: "",
      avgServiceMins: 8,
      dailyCapacity: 500,
      walkinReservePct: 20,
      requiredDocs: "",
      optionalDocs: "",
      openAllTime: true,
      serviceOpenTime: "",
      serviceCloseTime: "",
      onlineBookingOpenTime: "",
      onlineBookingCloseTime: "",
    }));
  }

  async function handleToggle(srv) {
    setError(""); setSuccess("");
    try {
      await serviceApi.update(srv.id, { isActive: !srv.isActive });
      setSuccess(`Service '${srv.serviceName}' (${srv.serviceCode}) saved.`);
      await loadData();
      publishCatalogRefresh("services");
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleDelete(srv) {
    if (!window.confirm(`Delete service "${srv.serviceName}" (${srv.serviceCode})?`)) return;
    setError(""); setSuccess("");
    try {
      await serviceApi.remove(srv.id);
      setSuccess(`Service '${srv.serviceName}' removed.`);
      await loadData();
      publishCatalogRefresh("services");
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <span className="badge badge-indigo">SERVICE STUDIO</span>
          <h1 className="page-title">Services Catalog</h1>
          <p className="page-subtitle">Configure queue services, average duration, and required visitor documents.</p>
        </div>
      </div>


      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="card">
        <div className="card-header">
          <h2 className="card-title"><Plus size={18} /> {editingServiceId ? "Edit Service" : "Add New Service"}</h2>
        </div>
        <form noValidate onSubmit={handleSubmit} className="grid-3">
          <div className="form-group">
            <label>Branch</label>
            {branches.length > 0 ? (
              <select className="form-control" value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })}>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name} (ID: {b.id})</option>)}
              </select>
            ) : (
              <input className="form-control" type="number" min="1" value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })} required />
            )}
          </div>
          <div className="form-group">
            <label>Service Code (e.g., OPD-01, LAB1)</label>
            <input className="form-control" placeholder="e.g. OPD-01" maxLength="16" pattern="[A-Za-z0-9_-]{1,16}" title="Use 1–16 letters, numbers, hyphens, or underscores." value={form.serviceCode} onChange={(e) => setForm({ ...form, serviceCode: e.target.value.toUpperCase() })} required />
          </div>
          <div className="form-group">
            <label>Service Name</label>
            <input className="form-control" placeholder="e.g. X-Ray Imaging" minLength="2" maxLength="100" value={form.serviceName} onChange={(e) => setForm({ ...form, serviceName: e.target.value })} required />
          </div>
          <div className="form-group">
            <label>Avg Service Minutes</label>
            <input className="form-control" type="number" min="1" max="240" value={form.avgServiceMins} onChange={(e) => setForm({ ...form, avgServiceMins: e.target.value })} required />
          </div>
          {user?.role === "ORG_ADMIN" && <div className="form-group">
            <label>Daily Token Limit</label>
            <input className="form-control" type="number" min="1" max="100000" value={form.dailyCapacity} onChange={(e) => setForm({ ...form, dailyCapacity: e.target.value })} required />
          </div>}
          <div className="form-group">
            <label>Required Documents</label>
            <input className="form-control" maxLength="500" placeholder="Comma-separated, e.g. Government ID, Prescription" value={form.requiredDocs} onChange={(e) => setForm({ ...form, requiredDocs: e.target.value })} />
          </div>
          <div className="form-group">
            <label>Optional Documents</label>
            <input className="form-control" maxLength="500" placeholder="Comma-separated, e.g. Insurance Card" value={form.optionalDocs} onChange={(e) => setForm({ ...form, optionalDocs: e.target.value })} />
          </div>
          <div className="form-group service-open-all-toggle">
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={form.openAllTime}
                onChange={(event) => setForm({ ...form, openAllTime: event.target.checked })}
              />
              <span>Open All Time (24/7 — No Time Restrictions)</span>
            </label>
          </div>
          {!form.openAllTime && (
            <div className="service-schedule-grid">
              <fieldset className="service-hours-section">
                <legend>Service Desk Operating Hours (Walk-In &amp; Counter Service)</legend>
                <div className="grid-2">
                  <div className="form-group">
                    <label htmlFor="serviceOpenTime">Service Open Time</label>
                    <input id="serviceOpenTime" className="form-control" type="time" value={form.serviceOpenTime} onChange={(event) => setForm({ ...form, serviceOpenTime: event.target.value })} required />
                  </div>
                  <div className="form-group">
                    <label htmlFor="serviceCloseTime">Service Close Time</label>
                    <input id="serviceCloseTime" className="form-control" type="time" value={form.serviceCloseTime} onChange={(event) => setForm({ ...form, serviceCloseTime: event.target.value })} required />
                  </div>
                </div>
              </fieldset>
              <fieldset className="service-hours-section">
                <legend>Online Booking Hours (Customer Portal Window)</legend>
                <div className="grid-2">
                  <div className="form-group">
                    <label htmlFor="onlineBookingOpenTime">Online Booking Open Time</label>
                    <input id="onlineBookingOpenTime" className="form-control" type="time" value={form.onlineBookingOpenTime} onChange={(event) => setForm({ ...form, onlineBookingOpenTime: event.target.value })} required />
                  </div>
                  <div className="form-group">
                    <label htmlFor="onlineBookingCloseTime">Online Booking Close Time</label>
                    <input id="onlineBookingCloseTime" className="form-control" type="time" value={form.onlineBookingCloseTime} onChange={(event) => setForm({ ...form, onlineBookingCloseTime: event.target.value })} required />
                  </div>
                </div>
              </fieldset>
            </div>
          )}
          <div style={{ display: "flex", alignItems: "flex-end", paddingBottom: 14 }}>
            <div className="btn-row">
              <button type="submit" className="btn btn-primary btn-full"><Plus size={16} /> {editingServiceId ? "Save Service" : "Add Service"}</button>
              {editingServiceId && <button type="button" className="btn btn-outline" onClick={cancelEdit}>Cancel</button>}
            </div>
          </div>
        </form>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Configured Services ({services.length})</h2>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>ID</th><th>Code</th><th>Service Name</th><th>Branch</th><th>Avg Time</th><th>Capacity / Reserve</th><th>Remaining Today</th><th>Required Docs</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {services.length === 0 ? (
                <tr><td colSpan="10" className="text-center muted-text">No services configured yet.</td></tr>
              ) : services.map((s) => (
                <tr key={s.id}>
                  <td>{s.id}</td>
                  <td><span className="badge badge-blue">{s.serviceCode}</span></td>
                  <td>
                    <strong>{s.serviceName}</strong>
                    <div className="muted-text" style={{ fontSize: 12 }}>{s.description || ""}</div>
                    <span className="service-schedule-badge">
                      {s.openAllTime !== false
                        ? "24/7 Open"
                        : `Desk: ${s.serviceOpenTime?.slice(0, 5) || "—"}–${s.serviceCloseTime?.slice(0, 5) || "—"} · Online: ${s.onlineBookingOpenTime?.slice(0, 5) || "—"}–${s.onlineBookingCloseTime?.slice(0, 5) || "—"}`}
                    </span>
                  </td>
                  <td>{s.branchId}</td>
                  <td>{s.avgServiceMins} mins</td>
                  <td>{s.dailyCapacity ?? 500} / {s.walkinReservePct ?? 20}%</td>
                  <td><strong>{s.remainingCapacity ?? s.availableSlots ?? "—"}</strong> / {s.dailyCapacity ?? 500}</td>
                  <td>{s.requiredDocs || "—"}</td>
                  <td><StatusBadge status={s.isActive ? "ACTIVE" : "CLOSED"} /></td>
                  <td>
                    <div className="actions-cell">
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => handleEdit(s)}>Edit</button>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => handleToggle(s)}>
                        {s.isActive ? "Disable" : "Enable"}
                      </button>
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDelete(s)}>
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
