import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Activity, Building2, Megaphone, QrCode, Send, Users, XCircle } from "lucide-react";
import { authApi } from "../api/authApi.js";
import { tenantBranchApi } from "../api/tenantBranchApi.js";
import { serviceApi } from "../../dev2-services-counters/api/serviceApi.js";
import { counterApi } from "../../dev2-services-counters/api/counterApi.js";
import { getUser } from "../utils/session.js";
import { getOrgLabels } from "../utils/orgLabels.js";
import httpClient, { getErrorMessage } from "../../../shared/api/httpClient.js";
import useActionStatus from "../../../shared/hooks/useActionStatus.js";
import { v2Api } from "../../../shared/api/v2Api.js";
import { useQueueSocket } from "../../../shared/hooks/useQueueSocket.js";
import StatusBadge from "../../../shared/components/StatusBadge.jsx";
import WorkspaceIllustration from "../../../shared/components/WorkspaceIllustration.jsx";
import { validateForm } from "../../../shared/utils/formValidation.js";
import { queueApi } from "../../dev3-queue-tokens/api/queueApi.js";
import { announcementApi } from "../../../shared/api/announcementApi.js";

function toSqlTime(value) {
  return value && value.length === 5 ? `${value}:00` : value;
}

export default function AdminDashboardPage() {
  const navigate = useNavigate();
  const currentUser = getUser();

  const [tenant, setTenant] = useState(null);
  const [branches, setBranches] = useState([]);
  const [users, setUsers] = useState([]);
  const [services, setServices] = useState([]);
  const [counters, setCounters] = useState([]);
  const [queueTokens, setQueueTokens] = useState([]);
  const [announcementDraft, setAnnouncementDraft] = useState("");
  const [resetServiceId, setResetServiceId] = useState("");
  const [editingBranchId, setEditingBranchId] = useState(null);
  const { data: liveQueue, connected: queueConnected, lastUpdated, refresh: refreshLiveQueue } = useQueueSocket(
    currentUser?.branchId || branches[0]?.id || 0,
    currentUser?.tenantId || 0,
    2500
  );
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useActionStatus();
  const [policyForm, setPolicyForm] = useState({
    vipEnabled: false,
    noShowGraceSeconds: 90,
    priorityGraceSeconds: 180,
    autoDispatchSeconds: 15,
    agingFactor: 1,
  });

  const [branchForm, setBranchForm] = useState({
    code: "", name: "", address: "", openTime: "00:00", closeTime: "23:59", cutoffMinutes: "0",
  });
  const [userForm, setUserForm] = useState({
    branchId: "", fullName: "", email: "", passwordHash: "", role: "STAFF",
  });

  async function loadDashboard() {
    if (!currentUser) return;
    setError("");
    try {
      const [allTenants, branchList, userList] = await Promise.all([
        tenantBranchApi.getTenants(),
        tenantBranchApi.getBranchesByTenant(currentUser.tenantId),
        authApi.getUsersByTenant(currentUser.tenantId),
      ]);
      const currentTenant = allTenants.find((t) => t.id === currentUser.tenantId) || null;
      setTenant(currentTenant);
      if (currentTenant) {
        setPolicyForm({
          vipEnabled: Boolean(currentTenant.vipEnabled),
          noShowGraceSeconds: currentTenant.noShowGraceSeconds ?? 90,
          priorityGraceSeconds: currentTenant.priorityGraceSeconds ?? 180,
          autoDispatchSeconds: currentTenant.autoDispatchSeconds ?? 15,
          agingFactor: currentTenant.agingFactor ?? 1,
        });
      }
      setBranches(branchList);
      setUsers(userList);
      if (branchList.length > 0 && !userForm.branchId) {
        setUserForm((prev) => ({ ...prev, branchId: String(branchList[0].id) }));
      }
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  useEffect(() => {
    if (!currentUser) { navigate("/login"); return; }
    if (currentUser.role !== "ORG_ADMIN") { navigate("/staff/desk"); return; }
    loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let active = true;
    async function refreshOperations() {
      if (!currentUser?.tenantId || branches.length === 0) return;
      try {
        const [serviceList, counterList, queueSnapshots] = await Promise.all([
          serviceApi.fetchAll(),
          counterApi.fetchAll(),
          Promise.all(branches.map((branch) => queueApi.getLiveQueue(branch.id, currentUser.tenantId))),
        ]);
        if (active) {
          setServices(Array.isArray(serviceList)
            ? serviceList.filter((service) => service.tenantId === currentUser?.tenantId && service.isActive !== false)
            : []);
          setCounters(Array.isArray(counterList)
            ? counterList.filter((counter) => counter.tenantId === currentUser.tenantId)
            : []);
          setQueueTokens(queueSnapshots.flatMap((snapshot) => snapshot.tokens || []));
        }
      } catch (requestError) {
        if (active) setError(getErrorMessage(requestError));
      }
    }
    refreshOperations();
    return () => { active = false; };
  }, [lastUpdated, branches, currentUser?.tenantId]);

  useEffect(() => {
    let active = true;
    async function loadAnnouncement() {
      if (!currentUser?.orgCode) return;
      try {
        const response = await announcementApi.get(currentUser.orgCode);
        if (active) setAnnouncementDraft(response.message || "");
      } catch (requestError) {
        if (active) setError(getErrorMessage(requestError));
      }
    }
    loadAnnouncement();
    return () => { active = false; };
  }, [currentUser?.orgCode]);

  if (!currentUser) return null;
  const labels = getOrgLabels(tenant?.orgCode || "", tenant?.uiLabelsJson, tenant?.industryType);
  const dailyCapacity = services.reduce((total, service) => total + Number(service.dailyCapacity || 0), 0);
  const activeTokenStatuses = new Set([
    "BOOKED", "READY", "HOLD_DOCS", "CALLED", "SERVING", "IN_SERVICE", "RECOVERY_QUEUED", "NO_SHOW_GRACE",
  ]);
  const activeTokensToday = queueTokens.filter((token) => activeTokenStatuses.has(String(token.status).toUpperCase())).length;
  const completedTokensToday = queueTokens.filter((token) => token.status === "COMPLETED").length;
  const openCounters = counters.filter((counter) => String(counter.status).toUpperCase() === "OPEN").length;

  async function handleCreateBranch(e) {
    e.preventDefault();
    if (!validateForm(e, setError)) return;
    setError(""); setSuccessMsg("");
    try {
      if (editingBranchId != null) {
        await tenantBranchApi.updateBranchHours(editingBranchId, {
          openTime: toSqlTime(branchForm.openTime),
          closeTime: toSqlTime(branchForm.closeTime),
          cutoffMinutes: String(branchForm.cutoffMinutes),
        }, currentUser.tenantId);
        setSuccessMsg(`Operating hours updated for '${branchForm.name}'.`);
        setEditingBranchId(null);
        setBranchForm({
          code: "", name: "", address: "", openTime: "00:00", closeTime: "23:59", cutoffMinutes: "0",
        });
        await loadDashboard();
        return;
      }

      await tenantBranchApi.createBranch({
        tenantId: currentUser.tenantId,
        code: branchForm.code.trim().toUpperCase(),
        name: branchForm.name.trim(),
        address: branchForm.address.trim(),
        openTime: toSqlTime(branchForm.openTime),
        closeTime: toSqlTime(branchForm.closeTime),
        latitude: 12.9716,
        longitude: 77.5946,
        geofenceRadiusMeters: 150,
        cutoffMinutes: Number(branchForm.cutoffMinutes),
        isActive: true,
      });
      setBranchForm({
        code: "", name: "", address: "", openTime: "00:00", closeTime: "23:59", cutoffMinutes: "0",
      });
      setSuccessMsg(`Branch '${branchForm.name.trim()}' created successfully.`);
      await loadDashboard();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  function handleEditBranchHours(branch) {
    setEditingBranchId(branch.id);
    setBranchForm({
      code: branch.code || "",
      name: branch.name || "",
      address: branch.address || "",
      openTime: branch.openTime?.slice(0, 5) || "00:00",
      closeTime: branch.closeTime?.slice(0, 5) || "23:59",
      cutoffMinutes: String(branch.cutoffMinutes ?? 0),
    });
  }

  function handleCancelBranchEdit() {
    setEditingBranchId(null);
    setBranchForm({
      code: "", name: "", address: "", openTime: "00:00", closeTime: "23:59", cutoffMinutes: "0",
    });
  }

  async function handleCreateUser(e) {
    e.preventDefault();
    if (!validateForm(e, setError)) return;
    setError(""); setSuccessMsg("");
    try {
      await authApi.register({
        tenantId: currentUser.tenantId,
        branchId: Number(userForm.branchId),
        fullName: userForm.fullName.trim(),
        email: userForm.email.trim(),
        passwordHash: userForm.passwordHash,
        role: userForm.role,
        isActive: true,
      });
      setUserForm((prev) => ({ ...prev, fullName: "", email: "", passwordHash: "", role: "STAFF" }));
      setSuccessMsg("Staff account created successfully.");
      await loadDashboard();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleSavePolicies(event) {
    event.preventDefault();
    if (!validateForm(event, setError)) return;
    setError(""); setSuccessMsg("");
    try {
      await v2Api.updatePolicies({
        vipEnabled: policyForm.vipEnabled,
        noShowGraceSeconds: Number(policyForm.noShowGraceSeconds),
        priorityGraceSeconds: Number(policyForm.priorityGraceSeconds),
        autoDispatchSeconds: Number(policyForm.autoDispatchSeconds),
        agingFactor: Number(policyForm.agingFactor),
      }, currentUser.tenantId);
      setSuccessMsg(`Queue policies updated (VIP Priority: ${policyForm.vipEnabled ? "ON" : "OFF"}, Aging: ${policyForm.agingFactor}).`);
      await loadDashboard();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleBranchStatus(branch) {
    setError(""); setSuccessMsg("");
    try {
      await tenantBranchApi.setBranchStatus(branch.id, !branch.isActive, currentUser.tenantId);
      setSuccessMsg(`Branch '${branch.name}' ${branch.isActive ? "deactivated" : "activated"}.`);
      await loadDashboard();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleDeleteBranch(branch) {
    if (!window.confirm(`Delete branch "${branch.name}"? All branch services and queue history will be removed.`)) return;
    setError(""); setSuccessMsg("");
    try {
      await tenantBranchApi.deleteBranch(branch.id, currentUser.tenantId);
      setSuccessMsg(`Branch '${branch.name}' deleted.`);
      await loadDashboard();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleDeleteStaff(staff) {
    if (!window.confirm(`Remove staff member "${staff.fullName}"?`)) return;
    setError(""); setSuccessMsg("");
    try {
      await authApi.deleteStaff(staff.id, currentUser.tenantId);
      setSuccessMsg(`Staff member '${staff.fullName}' removed.`);
      await loadDashboard();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleAnnouncementPublish(event) {
    event.preventDefault();
    const message = announcementDraft.trim();
    if (!message) {
      setError("Enter an announcement before publishing.");
      return;
    }
    setError(""); setSuccessMsg("");
    try {
      await announcementApi.publish(message);
      setAnnouncementDraft(message);
      setSuccessMsg("Emergency lobby announcement published.");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  async function handleAnnouncementClear() {
    setError(""); setSuccessMsg("");
    try {
      await announcementApi.publish("");
      setAnnouncementDraft("");
      setSuccessMsg("Lobby announcement cleared.");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  async function handleResetToday() {
    const branchId = currentUser.branchId || branches[0]?.id || 1;
    const selectedResetService = services.find((service) => String(service.id) === resetServiceId);
    const target = selectedResetService ? `${selectedResetService.serviceCode || selectedResetService.serviceName} queue` : "all service queues";
    if (!window.confirm(`Reset today's ${target} and unlock its counters?`)) return;
    setError("");
    setSuccessMsg("");
    try {
      await httpClient.post("/api/admin/queue/reset-today", null, {
        params: { branchId, serviceId: resetServiceId || undefined },
      });
      setSuccessMsg("All active tokens cleared and counters unlocked!");
      await Promise.all([refreshLiveQueue(), loadDashboard()]);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <span className="badge badge-blue">
            {tenant ? `${tenant.orgCode} • Tenant ID ${tenant.id}` : "ADMIN WORKSPACE"}
          </span>
          <h1 className="page-title">{tenant ? tenant.name : "Organization Dashboard"}</h1>
          <p className="page-subtitle">Signed in as {currentUser.fullName} ({currentUser.role})</p>
        </div>
        <div className="btn-row">
          <label className="sr-only" htmlFor="adminResetService">Service to reset</label>
          <select
            id="adminResetService"
            className="form-control"
            value={resetServiceId}
            onChange={(event) => setResetServiceId(event.target.value)}
          >
            <option value="">All Services</option>
            {services.map((service) => (
              <option key={service.id} value={service.id}>
                {service.serviceCode || service.serviceName}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-outline" onClick={handleResetToday}>
            Reset Queue &amp; Unlock Counters
          </button>
          <Link to="/admin/kiosk-qr" className="btn btn-primary"><QrCode size={16} /> Lobby QR</Link>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {successMsg && <div className="alert alert-success">{successMsg}</div>}

      <section className="admin-studio-illustration card">
        <div className="admin-studio-copy">
          <span className="hero-kicker">OPERATIONS STUDIO</span>
          <h2>Every branch, counter, and visitor in sync.</h2>
          <p>Manage your service network with live queue visibility and clear operational signals.</p>
          <div className="admin-studio-badges">
            <span><Activity size={15} /> Live queue health</span>
            <span><QrCode size={15} /> Rotating arrival QR</span>
            <span><Users size={15} /> Team workspace</span>
          </div>
        </div>
        <div className="workspace-art-float">
          <WorkspaceIllustration kind="branches" />
        </div>
      </section>

      <div className="stats-grid">
        <div className="stat-card stat-cyan">
          <div className="stat-label">Live Ready Queue</div>
          <div className="stat-value">{liveQueue.ready}</div>
          <div className="muted-text">{queueConnected ? "Live updates connected" : "Polling fallback active"}</div>
        </div>
        <div className="stat-card stat-success">
          <div className="stat-label">Daily Capacity</div>
          <div className="stat-value">{dailyCapacity}</div>
          <div className="muted-text">Across {services.length} service(s)</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Active Tokens Today</div>
          <div className="stat-value">{activeTokensToday}</div>
        </div>
        <div className="stat-card stat-indigo">
          <div className="stat-label">Completed Today</div>
          <div className="stat-value">{completedTokensToday}</div>
        </div>
        <div className="stat-card stat-warning">
          <div className="stat-label">Open Counters</div>
          <div className="stat-value">{openCounters}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">{labels.location}s</div>
          <div className="stat-value">{branches.length}</div>
        </div>
        <div className="stat-card stat-indigo">
          <div className="stat-label">{labels.station} Staff</div>
          <div className="stat-value">{users.length}</div>
        </div>
      </div>

      <section className="card emergency-announcement-card">
        <div className="card-header">
          <h2 className="card-title"><Megaphone size={18} /> Live Emergency Lobby Broadcast</h2>
          <span className="muted-text">Updates Lobby TV and visitor screens in a few seconds.</span>
        </div>
        <form onSubmit={handleAnnouncementPublish}>
          <div className="form-group">
            <label htmlFor="emergencyAnnouncement">Announcement</label>
            <textarea
              id="emergencyAnnouncement"
              className="form-control"
              rows="2"
              maxLength="500"
              value={announcementDraft}
              onChange={(event) => setAnnouncementDraft(event.target.value)}
              placeholder="Counter 2 open for express document verification"
            />
            <small>{announcementDraft.length}/500 characters</small>
          </div>
          <div className="btn-row">
            <button type="submit" className="btn btn-coral"><Send size={15} /> Publish Announcement</button>
            <button type="button" className="btn btn-outline" onClick={handleAnnouncementClear} disabled={!announcementDraft.trim()}>
              <XCircle size={15} /> Clear Announcement
            </button>
          </div>
        </form>
      </section>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Queue Policies</h2>
        </div>
        <form noValidate onSubmit={handleSavePolicies} className="grid-3">
          <label className="checkbox-row">
            <input type="checkbox" checked={policyForm.vipEnabled} onChange={(event) => setPolicyForm({ ...policyForm, vipEnabled: event.target.checked })} />
            Enable VIP priority
          </label>
          <div className="form-group">
            <label>Aging Factor (1–10)</label>
            <input className="form-control" type="number" min="1" max="10" value={policyForm.agingFactor} onChange={(event) => setPolicyForm({ ...policyForm, agingFactor: event.target.value })} required />
          </div>
          <div className="form-group">
            <label>No-Show Grace (seconds)</label>
            <input className="form-control" type="number" min="1" value={policyForm.noShowGraceSeconds} onChange={(event) => setPolicyForm({ ...policyForm, noShowGraceSeconds: event.target.value })} required />
          </div>
          <div className="form-group">
            <label>Priority Grace (seconds)</label>
            <input className="form-control" type="number" min="1" value={policyForm.priorityGraceSeconds} onChange={(event) => setPolicyForm({ ...policyForm, priorityGraceSeconds: event.target.value })} required />
          </div>
          <div className="form-group">
            <label>Auto-Dispatch Buffer (seconds)</label>
            <input className="form-control" type="number" min="1" value={policyForm.autoDispatchSeconds} onChange={(event) => setPolicyForm({ ...policyForm, autoDispatchSeconds: event.target.value })} required />
          </div>
          <div className="form-span-3">
            <button type="submit" className="btn btn-primary">Save Queue Policies</button>
          </div>
        </form>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title"><Building2 size={18} /> {labels.location}s &amp; Locations</h2>
          {editingBranchId != null && <span className="badge badge-amber">Editing operating hours</span>}
        </div>
        <form noValidate onSubmit={handleCreateBranch} className="grid-2">
          <div className="form-group">
            <label>Branch Code</label>
            <input className="form-control" placeholder="e.g. MAIN-02" minLength="1" maxLength="32" pattern="[A-Za-z0-9-]{1,32}" title="Use letters, numbers, or hyphens." value={branchForm.code} onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value })} required disabled={editingBranchId != null} />
          </div>
          <div className="form-group">
            <label>Branch Name</label>
            <input className="form-control" placeholder="e.g. South Branch" minLength="2" maxLength="120" value={branchForm.name} onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })} required disabled={editingBranchId != null} />
          </div>
          <div className="form-group form-span-2">
            <label>Branch Address</label>
            <input className="form-control" placeholder="Street address, city" minLength="2" maxLength="255" value={branchForm.address} onChange={(e) => setBranchForm({ ...branchForm, address: e.target.value })} required disabled={editingBranchId != null} />
          </div>
          <div className="form-group">
            <label>Opening Time</label>
            <input className="form-control" type="time" value={branchForm.openTime} onChange={(e) => setBranchForm({ ...branchForm, openTime: e.target.value })} required />
          </div>
          <div className="form-group">
            <label>Closing Time</label>
            <input className="form-control" type="time" value={branchForm.closeTime} onChange={(e) => setBranchForm({ ...branchForm, closeTime: e.target.value })} required />
          </div>
          <div className="form-group">
            <label>Online Booking Cutoff (minutes)</label>
            <input className="form-control" type="number" min="0" step="1" value={branchForm.cutoffMinutes} onChange={(e) => setBranchForm({ ...branchForm, cutoffMinutes: e.target.value })} required />
          </div>
          <div className="form-span-2">
            <div className="btn-row">
              <button type="submit" className="btn btn-primary">
                {editingBranchId != null ? "Save Operating Hours" : "Add Location"}
              </button>
              {editingBranchId != null && (
                <button type="button" className="btn btn-outline" onClick={handleCancelBranchEdit}>
                  Cancel
                </button>
              )}
            </div>
          </div>
        </form>

        <div className="table-wrap" style={{ marginTop: 18 }}>
          <table className="table">
            <thead>
              <tr><th>ID</th><th>Code</th><th>Name</th><th>Address</th><th>Hours</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {branches.map((b) => (
                <tr key={b.id}>
                  <td>{b.id}</td>
                  <td><strong>{b.code}</strong></td>
                  <td>{b.name}</td>
                  <td>{b.address}</td>
                  <td>{b.openTime || "00:00"} – {b.closeTime || "23:59"}</td>
                  <td><StatusBadge status={b.isActive ? "ACTIVE" : "CLOSED"} /></td>
                  <td><div className="actions-cell">
                    <Link to={`/kiosk?branchId=${b.id}`} className="btn btn-outline btn-sm">Open QR</Link>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => handleEditBranchHours(b)}>Edit Hours</button>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => handleBranchStatus(b)}>{b.isActive ? "Deactivate" : "Activate"}</button>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDeleteBranch(b)}>Delete</button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title"><Users size={18} /> {labels.station} Staff &amp; Admin Accounts</h2>
        </div>
        <form noValidate onSubmit={handleCreateUser} className="grid-3">
          <div className="form-group">
            <label>Branch</label>
            <select className="form-control" value={userForm.branchId} onChange={(e) => setUserForm({ ...userForm, branchId: e.target.value })} required>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name} (ID: {b.id})</option>)}
            </select>
          </div>
          <div className="form-group">
            <label>Full Name</label>
            <input className="form-control" placeholder="e.g. Kiran Patel" minLength="2" maxLength="100" value={userForm.fullName} onChange={(e) => setUserForm({ ...userForm, fullName: e.target.value })} required />
          </div>
          <div className="form-group">
            <label>Email</label>
            <input className="form-control" type="email" maxLength="150" placeholder="kiran@org.com" value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} required />
          </div>
          <div className="form-group">
            <label>Password</label>
            <input className="form-control" type="password" minLength="6" maxLength="255" value={userForm.passwordHash} onChange={(e) => setUserForm({ ...userForm, passwordHash: e.target.value })} required />
          </div>
          <div className="form-group">
            <label>Role</label>
            <select className="form-control" value={userForm.role} onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}>
              <option value="STAFF">STAFF</option>
              <option value="ORG_ADMIN">ORG_ADMIN</option>
            </select>
          </div>
          <div className="form-span-3">
            <button type="submit" className="btn btn-primary">Create Account</button>
          </div>
        </form>

        <div className="table-wrap" style={{ marginTop: 18 }}>
          <table className="table">
            <thead>
              <tr><th>ID</th><th>Name</th><th>Email</th><th>Branch</th><th>Role</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>{u.id}</td>
                  <td><strong>{u.fullName}</strong></td>
                  <td>{u.email}</td>
                  <td>{u.branchId ?? "-"}</td>
                  <td><StatusBadge status={u.role} /></td>
                  <td><StatusBadge status={u.isActive ? "ACTIVE" : "CLOSED"} /></td>
                  <td>{u.role === "STAFF" && <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDeleteStaff(u)}>Remove</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
