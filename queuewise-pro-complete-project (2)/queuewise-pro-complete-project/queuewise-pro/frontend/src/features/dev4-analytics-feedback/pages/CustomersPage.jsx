import { useState, useEffect } from "react";
import { Plus, RefreshCw, Trash2 } from "lucide-react";
import { customerApi } from "../api/customerApi.js";
import { getUser } from "../../dev1-auth-admin/utils/session.js";
import { getErrorMessage } from "../../../shared/api/httpClient.js";
import useActionStatus from "../../../shared/hooks/useActionStatus.js";
import StatusBadge from "../../../shared/components/StatusBadge.jsx";

export default function CustomersPage() {
  const user = getUser();
  const tenantId = user?.tenantId || 1;
  const [customers, setCustomers] = useState([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useActionStatus();
  const [form, setForm] = useState({ fullName: "", phone: "", email: "", defaultPriorityTier: "REGULAR" });

  async function loadCustomers() {
    setError("");
    try {
      const data = await customerApi.fetchAll();
      setCustomers(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  useEffect(() => { loadCustomers(); }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(""); setSuccess("");
    try {
      await customerApi.create({
        tenantId,
        fullName: form.fullName.trim(),
        phone: form.phone.trim(),
        email: form.email.trim() || null,
        defaultPriorityTier: form.defaultPriorityTier,
      });
      setForm({ fullName: "", phone: "", email: "", defaultPriorityTier: "REGULAR" });
      setSuccess("Customer registered.");
      await loadCustomers();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleDelete(c) {
    if (!window.confirm(`Delete customer "${c.fullName}"?`)) return;
    setError(""); setSuccess("");
    try {
      await customerApi.remove(c.id);
      setSuccess("Customer deleted.");
      await loadCustomers();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <span className="badge badge-purple">CRM &amp; VISITORS</span>
          <h1 className="page-title">Customers Directory</h1>
          <p className="page-subtitle">Manage registered visitors, priority tiers, and visit histories.</p>
        </div>
        <button type="button" className="btn btn-outline" onClick={loadCustomers}><RefreshCw size={15} /> Refresh</button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="card">
        <div className="card-header"><h2 className="card-title"><Plus size={18} /> Add Customer</h2></div>
        <form onSubmit={handleSubmit} className="grid-4">
          <div className="form-group">
            <label>Full Name</label>
            <input className="form-control" placeholder="e.g. Neha Verma" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} required />
          </div>
          <div className="form-group">
            <label>Phone Number</label>
            <input className="form-control" placeholder="+919900112233" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
          </div>
          <div className="form-group">
            <label>Email</label>
            <input className="form-control" type="email" placeholder="neha@example.com" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div className="form-group">
            <label>Priority Tier</label>
            <select className="form-control" value={form.defaultPriorityTier} onChange={(e) => setForm({ ...form, defaultPriorityTier: e.target.value })}>
              <option value="REGULAR">REGULAR</option>
              <option value="SENIOR_CITIZEN">SENIOR_CITIZEN</option>
              <option value="PREGNANT">PREGNANT</option>
              <option value="PWD_DISABLED">PWD_DISABLED</option>
              <option value="VIP">VIP</option>
            </select>
          </div>
          <div className="form-span-4">
            <button type="submit" className="btn btn-primary"><Plus size={16} /> Add Customer</button>
          </div>
        </form>
      </div>

      <div className="card">
        <div className="card-header"><h2 className="card-title">Registered Customers ({customers.length})</h2></div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>ID</th><th>Full Name</th><th>Phone</th><th>Email</th><th>Priority</th><th>Visits</th><th>No-Shows</th><th>Action</th></tr>
            </thead>
            <tbody>
              {customers.length === 0 ? (
                <tr><td colSpan="8" className="text-center muted-text">No customers found.</td></tr>
              ) : customers.map((c) => (
                <tr key={c.id}>
                  <td>{c.id}</td>
                  <td><strong>{c.fullName}</strong></td>
                  <td>{c.phone}</td>
                  <td>{c.email || "—"}</td>
                  <td><StatusBadge status={c.defaultPriorityTier} /></td>
                  <td>{c.totalVisits}</td>
                  <td>{c.noShowCount}</td>
                  <td>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDelete(c)}>
                      <Trash2 size={13} />
                    </button>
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
