import { useState, useEffect } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { RefreshCw, Star, Trash2 } from "lucide-react";
import { feedbackApi } from "../api/feedbackApi.js";
import { tokenApi } from "../../dev3-queue-tokens/api/tokenApi.js";
import { tenantBranchApi } from "../../dev1-auth-admin/api/tenantBranchApi.js";
import { getUser } from "../../dev1-auth-admin/utils/session.js";
import { getErrorMessage } from "../../../shared/api/httpClient.js";
import useActionStatus from "../../../shared/hooks/useActionStatus.js";
import { parseFeedbackComment } from "../utils/feedbackPresentation.js";

function findStoredCustomerTicket(tokenId) {
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key?.startsWith("qw_customer_ticket_")) continue;
    try {
      const ticket = JSON.parse(localStorage.getItem(key) || "null");
      const source = String(ticket?.source || "").toUpperCase();
      if (String(ticket?.id ?? ticket?.tokenId) === String(tokenId)
          && !["WALK_IN", "OFFLINE_SYNC"].includes(source)) {
        return ticket;
      }
    } catch {
      continue;
    }
  }
  return null;
}

export default function FeedbackPage() {
  const [searchParams] = useSearchParams();
  const searchParamsKey = searchParams.toString();
  const { orgCode: routeOrgCode } = useParams();
  const user = getUser();
  const tenantId = user?.tenantId || 1;
  const branchId = user?.branchId || 1;
  const hasVisitorTokenParam = searchParams.has("tokenId");
  const rawVisitorTokenId = searchParams.get("tokenId") || "";
  const visitorTokenId = /^\d+$/.test(rawVisitorTokenId) ? Number(rawVisitorTokenId) : null;

  const [items, setItems] = useState([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useActionStatus();
  const [visitorTenantId, setVisitorTenantId] = useState(() =>
    Number(searchParams.get("tenantId")) || null
  );
  const [visitorOrgCode, setVisitorOrgCode] = useState(routeOrgCode || "");
  const [visitorToken, setVisitorToken] = useState(null);
  const [visitorLoading, setVisitorLoading] = useState(false);
  const [visitorRating, setVisitorRating] = useState(5);
  const [visitorComment, setVisitorComment] = useState("");
  const [visitorSubmitting, setVisitorSubmitting] = useState(false);
  const [form, setForm] = useState({
    tokenId: searchParams.get("tokenId") || "",
    serviceId: "1",
    counterId: "1",
    customerId: "1",
    rating: 5,
    waitSatisfaction: 5,
    comment: "",
  });

  async function loadAll() {
    setError("");
    try {
      const data = await feedbackApi.fetchAll();
      setItems(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  useEffect(() => {
    if (!hasVisitorTokenParam && user?.role === "ORG_ADMIN") loadAll();
  }, [hasVisitorTokenParam, user?.role]);

  useEffect(() => {
    if (!hasVisitorTokenParam) return undefined;
    let active = true;
    async function loadVisitorTicket() {
      setError("");
      setVisitorToken(null);
      if (!visitorTokenId) {
        setError("A valid tokenId is required to leave visitor feedback.");
        return;
      }
      setVisitorLoading(true);
      try {
        const params = new URLSearchParams(searchParamsKey);
        const storedTicket = findStoredCustomerTicket(visitorTokenId);
        const orgCode = routeOrgCode || params.get("org") || storedTicket?.orgCode || "";
        let resolvedTenantId = Number(params.get("tenantId")) || null;
        if (!resolvedTenantId && !routeOrgCode && !params.get("org")) {
          resolvedTenantId = Number(storedTicket?.tenantId) || null;
        }
        if (!resolvedTenantId && orgCode) {
          const tenants = await tenantBranchApi.getTenants();
          const tenant = tenants.find((item) =>
            item.orgCode?.trim().toUpperCase() === orgCode.trim().toUpperCase()
          );
          if (!tenant) throw new Error(`No organization found with code "${orgCode}".`);
          resolvedTenantId = Number(tenant.id);
        }
        resolvedTenantId = resolvedTenantId
          || Number(storedTicket?.tenantId)
          || Number(user?.tenantId)
          || null;
        if (!resolvedTenantId) {
          throw new Error("The organization for this ticket could not be determined.");
        }
        if (!active) return;
        setVisitorTenantId(resolvedTenantId);
        setVisitorOrgCode(orgCode);
        const ticket = await tokenApi.getToken(visitorTokenId, resolvedTenantId);
        if (active) setVisitorToken(ticket);
      } catch (requestError) {
        if (active) setError(getErrorMessage(requestError));
      } finally {
        if (active) setVisitorLoading(false);
      }
    }
    loadVisitorTicket();
    return () => { active = false; };
  }, [hasVisitorTokenParam, rawVisitorTokenId, searchParamsKey, routeOrgCode, user?.tenantId, visitorTokenId]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(""); setSuccess("");
    try {
      await feedbackApi.create({
        tenantId, branchId,
        tokenId: Number(form.tokenId),
        serviceId: Number(form.serviceId),
        counterId: form.counterId ? Number(form.counterId) : null,
        customerId: Number(form.customerId),
        rating: Number(form.rating),
        waitSatisfaction: Number(form.waitSatisfaction),
        comment: form.comment.trim() || null,
      });
      setForm((prev) => ({ ...prev, tokenId: "", comment: "" }));
      setSuccess(`Thank you! Your ${Number(form.rating)}-star feedback has been recorded.`);
      await loadAll();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleVisitorSubmit(event) {
    event.preventDefault();
    if (!visitorToken || !visitorTenantId) return;
    setError("");
    setSuccess("");
    setVisitorSubmitting(true);
    try {
      await feedbackApi.createForToken(visitorTokenId, {
        tenantId: visitorTenantId,
        branchId: visitorToken.branchId,
        serviceId: visitorToken.serviceId,
        tokenId: visitorTokenId,
        customerId: visitorToken.customerId,
        overallRating: Number(visitorRating),
        comments: visitorComment.trim() || null,
      }, visitorTenantId);
      setSuccess("Thank you! Your feedback has been recorded.");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setVisitorSubmitting(false);
    }
  }

  async function handleDelete(f) {
    setError(""); setSuccess("");
    try {
      await feedbackApi.remove(f.id);
      setSuccess("Feedback deleted.");
      await loadAll();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  if (hasVisitorTokenParam) {
    const isCompleted = visitorToken?.status === "COMPLETED";
    const returnPath = visitorOrgCode
      ? `/org/${encodeURIComponent(visitorOrgCode)}/ticket`
      : "/ticket";
    return (
      <div className="container">
        <div className="page-header">
          <div>
            <span className="badge badge-purple">VISITOR FEEDBACK</span>
            <h1 className="page-title">Rate Your Service</h1>
            <p className="page-subtitle">
              {visitorToken ? `Token ${visitorToken.tokenNumber || `#${visitorTokenId}`}` : "Submit feedback for your completed visit."}
            </p>
          </div>
        </div>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {success && <div className="alert alert-success" role="status">{success}</div>}
        {visitorLoading && <div className="card muted-text">Loading your ticket…</div>}
        {!visitorLoading && visitorToken && !isCompleted && (
          <div className="alert alert-info" role="status">Feedback is available after this token is completed.</div>
        )}
        {!visitorLoading && isCompleted && (
          <form className="card customer-feedback-card" onSubmit={handleVisitorSubmit}>
            <h2>How was your service?</h2>
            <div className="form-group">
              <span className="form-label">Rating (1–5 stars)</span>
              <div role="group" aria-label="Rate your service" style={{ display: "flex", gap: 4 }}>
                {[1, 2, 3, 4, 5].map((rating) => (
                  <button
                    key={rating}
                    type="button"
                    aria-label={`${rating} star${rating === 1 ? "" : "s"}`}
                    aria-pressed={visitorRating === rating}
                    onClick={() => setVisitorRating(rating)}
                    style={{ border: 0, background: "transparent", color: rating <= visitorRating ? "#b45309" : "#94a3b8", fontSize: 26, cursor: "pointer", padding: "2px 5px" }}
                  >
                    ★
                  </button>
                ))}
              </div>
            </div>
            <div className="form-group">
              <label htmlFor="visitorFeedbackComment">Optional Comment</label>
              <textarea
                id="visitorFeedbackComment"
                className="form-control"
                rows="3"
                maxLength="500"
                value={visitorComment}
                onChange={(event) => setVisitorComment(event.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={visitorSubmitting}>
              {visitorSubmitting ? "Submitting..." : "Submit Feedback"}
            </button>
          </form>
        )}
        <Link className="btn btn-outline" to={returnPath}>Return to My Ticket</Link>
      </div>
    );
  }

  if (user?.role !== "ORG_ADMIN") {
    return (
      <div className="container">
        <div className="card">
          <h1 className="page-title">Visitor Feedback</h1>
          <p className="muted-text">Open the feedback link from your completed ticket to submit a rating.</p>
        </div>
      </div>
    );
  }

  const avgRating = items.length > 0 ? (items.reduce((sum, x) => sum + (x.rating || 0), 0) / items.length).toFixed(1) : "—";

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <span className="badge badge-purple">EXPERIENCE</span>
          <h1 className="page-title">Post-Visit Feedback</h1>
          <p className="page-subtitle">Collect ratings and wait-time satisfaction after token completion.</p>
        </div>
        <button type="button" className="btn btn-outline" onClick={loadAll}><RefreshCw size={15} /> Refresh</button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="stats-grid" style={{ maxWidth: 460 }}>
        <div className="stat-card stat-warning"><div className="stat-label">Average Rating</div><div className="stat-value">{avgRating} / 5</div></div>
        <div className="stat-card stat-indigo"><div className="stat-label">Responses</div><div className="stat-value">{items.length}</div></div>
      </div>

      <div className="card">
        <div className="card-header"><h2 className="card-title"><Star size={18} /> Submit Feedback</h2></div>
        <form onSubmit={handleSubmit} className="grid-4">
          <div className="form-group"><label>Token ID (unique)</label><input className="form-control" type="number" min="1" placeholder="e.g. 7" value={form.tokenId} onChange={(e) => setForm({ ...form, tokenId: e.target.value })} required /></div>
          <div className="form-group"><label>Service ID</label><input className="form-control" type="number" min="1" value={form.serviceId} onChange={(e) => setForm({ ...form, serviceId: e.target.value })} required /></div>
          <div className="form-group"><label>Counter ID</label><input className="form-control" type="number" min="1" value={form.counterId} onChange={(e) => setForm({ ...form, counterId: e.target.value })} /></div>
          <div className="form-group"><label>Customer ID</label><input className="form-control" type="number" min="1" value={form.customerId} onChange={(e) => setForm({ ...form, customerId: e.target.value })} required /></div>
          <div className="form-group"><label>Rating (1–5)</label><input className="form-control" type="number" min="1" max="5" value={form.rating} onChange={(e) => setForm({ ...form, rating: e.target.value })} required /></div>
          <div className="form-group"><label>Wait Satisfaction (1–5)</label><input className="form-control" type="number" min="1" max="5" value={form.waitSatisfaction} onChange={(e) => setForm({ ...form, waitSatisfaction: e.target.value })} required /></div>
          <div className="form-group form-span-2"><label>Comment</label><input className="form-control" placeholder="Share your experience..." value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} /></div>
          <div><button type="submit" className="btn btn-primary">Submit Feedback</button></div>
        </form>
      </div>

      <div className="card">
        <div className="card-header"><h2 className="card-title">All Feedback ({items.length})</h2></div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>ID</th><th>Token</th><th>Service</th><th>Rating</th><th>Wait Score</th><th>Comment</th><th>Action</th></tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr><td colSpan="7" className="text-center muted-text">No feedback submitted yet.</td></tr>
              ) : items.map((f) => (
                <tr key={f.id}>
                  <td>{f.id}</td>
                  <td><strong>#{f.tokenId}</strong></td>
                  <td>#{f.serviceId}</td>
                  <td><span className="badge badge-amber">{f.rating} ★</span></td>
                  <td>{f.waitSatisfaction} / 5</td>
                  <td>
                    {parseFeedbackComment(f.comment).tags.map((tag) => <span className="badge badge-purple" key={tag}>{tag} </span>)}
                    {parseFeedbackComment(f.comment).comment || "—"}
                  </td>
                  <td><button type="button" className="btn btn-danger btn-sm" onClick={() => handleDelete(f)}><Trash2 size={13} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
