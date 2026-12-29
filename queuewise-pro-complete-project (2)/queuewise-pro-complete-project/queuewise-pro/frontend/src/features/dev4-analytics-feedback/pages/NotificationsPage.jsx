import { useState, useEffect } from "react";
import { Bell, Check, Plus, RefreshCw, Trash2 } from "lucide-react";
import { notificationApi } from "../api/notificationApi.js";
import { getUser } from "../../dev1-auth-admin/utils/session.js";
import { getErrorMessage } from "../../../shared/api/httpClient.js";
import useActionStatus from "../../../shared/hooks/useActionStatus.js";
import StatusBadge from "../../../shared/components/StatusBadge.jsx";

export default function NotificationsPage() {
  const user = getUser();
  const tenantId = user?.tenantId || 1;
  const branchId = user?.branchId || 1;

  const [items, setItems] = useState([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useActionStatus();
  const [form, setForm] = useState({ tokenId: "1", customerId: "1", type: "LEAVE_NOW", title: "", message: "", deliveryChannel: "IN_APP" });

  async function loadAll() {
    setError("");
    try {
      const data = await notificationApi.fetchAll();
      setItems(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  useEffect(() => { loadAll(); }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(""); setSuccess("");
    try {
      await notificationApi.create({
        tenantId, branchId,
        tokenId: Number(form.tokenId),
        customerId: Number(form.customerId),
        type: form.type,
        title: form.title.trim(),
        message: form.message.trim(),
        deliveryChannel: form.deliveryChannel,
        isDelivered: true,
        isAcknowledged: false,
      });
      setForm((prev) => ({ ...prev, title: "", message: "" }));
      setSuccess("Notification sent.");
      await loadAll();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleAck(n) {
    setError(""); setSuccess("");
    try {
      await notificationApi.update(n.id, { isAcknowledged: true, acknowledgedAt: new Date().toISOString() });
      setSuccess("Notification acknowledged.");
      await loadAll();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleDelete(n) {
    setError(""); setSuccess("");
    try {
      await notificationApi.remove(n.id);
      setSuccess("Notification removed.");
      await loadAll();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <span className="badge badge-purple">ALERTS</span>
          <h1 className="page-title">Notifications Center</h1>
          <p className="page-subtitle">Dispatch and track visitor call-ups, leave-now nudges, and grace alerts.</p>
        </div>
        <button type="button" className="btn btn-outline" onClick={loadAll}><RefreshCw size={15} /> Refresh</button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="card">
        <div className="card-header"><h2 className="card-title"><Plus size={18} /> Send Alert</h2></div>
        <form onSubmit={handleSubmit} className="grid-4">
          <div className="form-group"><label>Token ID</label><input className="form-control" type="number" min="1" value={form.tokenId} onChange={(e) => setForm({ ...form, tokenId: e.target.value })} required /></div>
          <div className="form-group"><label>Customer ID</label><input className="form-control" type="number" min="1" value={form.customerId} onChange={(e) => setForm({ ...form, customerId: e.target.value })} required /></div>
          <div className="form-group">
            <label>Type</label>
            <select className="form-control" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              <option value="LEAVE_NOW">LEAVE_NOW</option>
              <option value="TOKEN_CALLED">TOKEN_CALLED</option>
              <option value="TOKEN_ISSUED">TOKEN_ISSUED</option>
              <option value="RECOVERY_ALERT">RECOVERY_ALERT</option>
              <option value="FEEDBACK_REQUEST">FEEDBACK_REQUEST</option>
            </select>
          </div>
          <div className="form-group">
            <label>Channel</label>
            <select className="form-control" value={form.deliveryChannel} onChange={(e) => setForm({ ...form, deliveryChannel: e.target.value })}>
              <option value="IN_APP">IN_APP</option>
              <option value="WEB_PUSH">WEB_PUSH</option>
              <option value="SMS">SMS</option>
            </select>
          </div>
          <div className="form-group form-span-2"><label>Title</label><input className="form-control" placeholder="e.g. Proceed to Counter C-01" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></div>
          <div className="form-group form-span-2"><label>Message</label><input className="form-control" placeholder="Short visitor alert message" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} required /></div>
          <div><button type="submit" className="btn btn-primary"><Bell size={15} /> Send Alert</button></div>
        </form>
      </div>

      <div className="card">
        <div className="card-header"><h2 className="card-title">Recent Alerts ({items.length})</h2></div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>ID</th><th>Token</th><th>Type</th><th>Title &amp; Message</th><th>Channel</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr><td colSpan="7" className="text-center muted-text">No notifications yet.</td></tr>
              ) : items.map((n) => (
                <tr key={n.id}>
                  <td>{n.id}</td>
                  <td><strong>#{n.tokenId}</strong></td>
                  <td><StatusBadge status={n.type} /></td>
                  <td><strong>{n.title}</strong><div className="muted-text" style={{ fontSize: 12 }}>{n.message}</div></td>
                  <td>{n.deliveryChannel}</td>
                  <td><StatusBadge status={n.isAcknowledged ? "VERIFIED" : "PENDING"} /></td>
                  <td>
                    <div className="actions-cell">
                      {!n.isAcknowledged && (
                        <button type="button" className="btn btn-success btn-sm" onClick={() => handleAck(n)}><Check size={13} /> Ack</button>
                      )}
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDelete(n)}><Trash2 size={13} /></button>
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
