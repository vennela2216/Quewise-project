import { useEffect, useMemo, useState } from "react";
import { Activity, RefreshCw, Star } from "lucide-react";
import { feedbackApi } from "../api/feedbackApi.js";
import { serviceApi } from "../../dev2-services-counters/api/serviceApi.js";
import { getUser } from "../../dev1-auth-admin/utils/session.js";
import { getErrorMessage } from "../../../shared/api/httpClient.js";
import { useQueueSocket } from "../../../shared/hooks/useQueueSocket.js";
import { parseFeedbackComment } from "../utils/feedbackPresentation.js";

export default function AdminFeedbackPage() {
  const user = getUser();
  const tenantId = user?.tenantId || 0;
  const branchId = user?.branchId || 0;
  const { lastUpdated, connected } = useQueueSocket(branchId, tenantId, 15000);
  const [reviews, setReviews] = useState([]);
  const [services, setServices] = useState([]);
  const [error, setError] = useState("");
  const [starFilter, setStarFilter] = useState("all");
  const [serviceFilter, setServiceFilter] = useState("all");

  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const [feed, serviceList] = await Promise.all([
          feedbackApi.fetchFeed(tenantId),
          serviceApi.fetchAll(),
        ]);
        if (!active) return;
        setReviews(Array.isArray(feed) ? feed : []);
        setServices(Array.isArray(serviceList)
          ? serviceList.filter((service) => service.tenantId === tenantId)
          : []);
        setError("");
      } catch (requestError) {
        if (active) setError(getErrorMessage(requestError));
      }
    }
    refresh();
    const timer = window.setInterval(refresh, 15000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [tenantId, lastUpdated]);

  const average = reviews.length
    ? (reviews.reduce((sum, review) => sum + Number(review.rating || 0), 0) / reviews.length).toFixed(1)
    : "—";
  const distribution = [5, 4, 3, 2, 1].map((rating) => ({
    rating,
    count: reviews.filter((review) => Number(review.rating) === rating).length,
  }));
  const serviceBreakdown = useMemo(() => services.map((service) => {
    const items = reviews.filter((review) => String(review.serviceId) === String(service.id));
    const rating = items.length
      ? (items.reduce((sum, review) => sum + Number(review.rating || 0), 0) / items.length).toFixed(1)
      : "—";
    return { ...service, count: items.length, rating };
  }), [reviews, services]);
  const filteredReviews = reviews.filter((review) =>
    (starFilter === "all" || Number(review.rating) === Number(starFilter))
    && (serviceFilter === "all" || String(review.serviceId) === String(serviceFilter))
  );

  return (
    <div className="container feedback-console-page">
      <div className="page-header">
        <div>
          <span className="badge badge-purple">CUSTOMER EXPERIENCE</span>
          <h1 className="page-title">Customer Sentiment &amp; Live Feedback Wall</h1>
          <p className="page-subtitle">Organization-wide service ratings and recent visitor reviews.</p>
        </div>
        <button type="button" className="btn btn-outline" onClick={() => window.location.reload()}>
          <RefreshCw size={15} /> Refresh
        </button>
      </div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="feedback-console-status"><Activity size={15} /> {connected ? "Live updates connected" : "Polling for updates"}</div>

      <section className="feedback-console-summary">
        <article className="feedback-console-score">
          <span>Overall Organization CSAT Score</span>
          <strong><Star size={24} fill="currentColor" /> {average} <small>/ 5.0</small></strong>
        </article>
        <article className="feedback-console-score">
          <span>Total Reviews</span>
          <strong>{reviews.length}</strong>
        </article>
        <article className="feedback-distribution">
          <h2>Rating Distribution</h2>
          {distribution.map(({ rating, count }) => (
            <div className="feedback-distribution-row" key={rating}>
              <span>{rating} ★</span>
              <div className="feedback-distribution-track"><i style={{ width: `${reviews.length ? count / reviews.length * 100 : 0}%` }} /></div>
              <small>{count}</small>
            </div>
          ))}
        </article>
      </section>

      <section className="feedback-service-breakdown">
        <div className="feedback-section-heading"><h2>Service-Wise Rating Breakdown</h2></div>
        <div className="feedback-filter-pills" aria-label="Filter by service">
          <button type="button" className={serviceFilter === "all" ? "active" : ""} onClick={() => setServiceFilter("all")}>All services</button>
          {serviceBreakdown.map((service) => (
            <button type="button" key={service.id} className={serviceFilter === String(service.id) ? "active" : ""} onClick={() => setServiceFilter(String(service.id))}>
              {service.serviceName || service.name} · {service.rating} ★
            </button>
          ))}
        </div>
      </section>

      <section className="feedback-live-feed">
        <div className="feedback-section-heading"><h2>Latest Customer Reviews</h2></div>
        <div className="feedback-filter-pills" aria-label="Filter by star rating">
          {["all", 5, 4, 3, 2, 1].map((rating) => (
            <button type="button" key={rating} className={starFilter === rating ? "active" : ""} onClick={() => setStarFilter(rating)}>
              {rating === "all" ? "All ratings" : `${rating} ★`}
            </button>
          ))}
        </div>
        <div className="feedback-review-list">
          {filteredReviews.map((review) => {
            const parsed = parseFeedbackComment(review.comments ?? review.comment);
            return (
              <article className="feedback-review-card" key={review.id}>
                <div className="feedback-review-heading">
                  <div><strong>{review.visitorName || "Visitor"}</strong><span>Token {review.tokenNumber || "—"} · {review.serviceName || "Service"}</span></div>
                  <strong className="feedback-review-rating">{"★".repeat(Number(review.rating || 0))} <small>{review.rating}/5</small></strong>
                </div>
                {parsed.tags.length > 0 && <div className="feedback-review-tags">{parsed.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>}
                {parsed.comment && <p>{parsed.comment}</p>}
                <time>{review.createdAt ? new Date(review.createdAt).toLocaleString() : "Recently submitted"}</time>
              </article>
            );
          })}
          {filteredReviews.length === 0 && <p className="muted-text feedback-empty">No reviews match these filters yet.</p>}
        </div>
      </section>
    </div>
  );
}
