import { useEffect, useMemo, useState } from "react";
import { Activity, RefreshCw, Star } from "lucide-react";
import { feedbackApi } from "../api/feedbackApi.js";
import { getUser } from "../../dev1-auth-admin/utils/session.js";
import { getErrorMessage } from "../../../shared/api/httpClient.js";
import { useQueueSocket } from "../../../shared/hooks/useQueueSocket.js";
import { parseFeedbackComment } from "../utils/feedbackPresentation.js";

export default function StaffFeedbackPage() {
  const user = getUser();
  const tenantId = user?.tenantId || 0;
  const branchId = user?.branchId || 0;
  const { lastUpdated, connected } = useQueueSocket(branchId, tenantId, 12000);
  const [reviews, setReviews] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const feed = await feedbackApi.fetchFeed(tenantId);
        if (!active) return;
        setReviews(Array.isArray(feed)
          ? feed.filter((review) => String(review.branchId) === String(branchId))
          : []);
        setError("");
      } catch (requestError) {
        if (active) setError(getErrorMessage(requestError));
      }
    }
    refresh();
    const timer = window.setInterval(refresh, 12000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [branchId, tenantId, lastUpdated]);

  const average = reviews.length
    ? (reviews.reduce((sum, review) => sum + Number(review.rating || 0), 0) / reviews.length).toFixed(1)
    : "—";
  const positivePct = reviews.length
    ? Math.round(reviews.filter((review) => Number(review.rating) >= 4).length / reviews.length * 100)
    : 0;
  const distribution = [5, 4, 3, 2, 1].map((rating) => ({
    rating,
    count: reviews.filter((review) => Number(review.rating) === rating).length,
  }));
  const praiseTags = useMemo(() => {
    const counts = new Map();
    reviews.forEach((review) => parseFeedbackComment(review.comments ?? review.comment).tags.forEach((tag) => {
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }));
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [reviews]);

  return (
    <div className="container feedback-console-page">
      <div className="page-header">
        <div>
          <span className="badge badge-purple">BRANCH EXPERIENCE</span>
          <h1 className="page-title">Visitor Feedback</h1>
          <p className="page-subtitle">Live branch and counter feedback from recent visits.</p>
        </div>
        <button type="button" className="btn btn-outline" onClick={() => window.location.reload()}>
          <RefreshCw size={15} /> Refresh
        </button>
      </div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="feedback-console-status"><Activity size={15} /> {connected ? "Live updates connected" : "Polling for updates"}</div>

      <section className="feedback-console-summary feedback-staff-summary">
        <article className="feedback-console-score">
          <span>Branch / Counter CSAT Pulse</span>
          <strong><Star size={24} fill="currentColor" /> {average} <small>/ 5.0</small></strong>
        </article>
        <article className="feedback-console-score">
          <span>Positive Reviews</span>
          <strong>{positivePct}<small>%</small></strong>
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
        <article className="feedback-staff-praise">
          <h2>Recent Praise</h2>
          <div className="feedback-review-tags">
            {praiseTags.length
              ? praiseTags.map(([tag, count]) => <span key={tag}>{tag} · {count}</span>)
              : <small>No tagged praise yet.</small>}
          </div>
        </article>
      </section>

      <section className="feedback-live-feed">
        <div className="feedback-section-heading"><h2>Live Branch Feedback</h2><span>{reviews.length} reviews</span></div>
        <div className="feedback-review-list">
          {reviews.map((review) => {
            const parsed = parseFeedbackComment(review.comments ?? review.comment);
            return (
              <article className="feedback-review-card" key={review.id}>
                <div className="feedback-review-heading">
                  <div><strong>{review.visitorName || "Visitor"} · Token {review.tokenNumber || "—"}</strong><span>{review.serviceName || "Service"} · {review.counterLabel || "Counter unassigned"}</span></div>
                  <strong className="feedback-review-rating">{"★".repeat(Number(review.rating || 0))} <small>{review.rating}/5</small></strong>
                </div>
                {parsed.tags.length > 0 && <div className="feedback-review-tags">{parsed.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>}
                {parsed.comment && <p>{parsed.comment}</p>}
                <time>{review.createdAt ? new Date(review.createdAt).toLocaleString() : "Recently submitted"}</time>
              </article>
            );
          })}
          {reviews.length === 0 && <p className="muted-text feedback-empty">No visitor reviews for this branch yet.</p>}
        </div>
      </section>
    </div>
  );
}
