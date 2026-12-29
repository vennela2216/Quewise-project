import { Star } from "lucide-react";
import { parseFeedbackComment } from "../utils/feedbackPresentation.js";

export default function FeedbackWall({ feedback = [], services = [], queueTokens = [], branchId, title }) {
  const today = new Date().toDateString();
  const reviews = feedback.filter((item) =>
    (branchId == null || String(item.branchId) === String(branchId))
    && (!item.createdAt || new Date(item.createdAt).toDateString() === today)
  );
  const average = reviews.length
    ? reviews.reduce((total, item) => total + Number(item.rating || 0), 0) / reviews.length
    : 0;
  const serviceNames = new Map(services.map((service) => [String(service.id), service.serviceName]));
  const tokenNumbers = new Map(queueTokens.map((token) => [String(token.id), token.tokenNumber]));

  return (
    <section className="card feedback-wall-card" aria-label={title}>
      <div className="card-header">
        <div>
          <h2 className="card-title">{title}</h2>
          <p className="muted-text">Visitor sentiment updates live via queue events and polling.</p>
        </div>
        <span className="badge badge-green">{reviews.length} reviews today</span>
      </div>
      <div className="feedback-wall-summary">
        <div className="feedback-csat-score">
          <span>Overall CSAT</span>
          <strong>{average.toFixed(1)}<small> / 5.0</small></strong>
          <span className="feedback-csat-stars" aria-label={`${average.toFixed(1)} out of 5 stars`}>{"★".repeat(Math.round(average))}{"☆".repeat(5 - Math.round(average))}</span>
        </div>
        <div className="feedback-distribution" aria-label="Star rating distribution">
          {[5, 4, 3, 2, 1].map((rating) => {
            const count = reviews.filter((item) => Number(item.rating) === rating).length;
            const width = reviews.length ? count * 100 / reviews.length : 0;
            return (
              <div className="feedback-distribution-row" key={rating}>
                <span>{rating} <Star size={13} fill="currentColor" /></span>
                <div className="feedback-distribution-track"><i style={{ width: `${width}%` }} /></div>
                <small>{count}</small>
              </div>
            );
          })}
        </div>
      </div>
      {reviews.length ? (
        <div className="feedback-wall-feed" aria-label="Recent visitor reviews">
          {reviews.slice(0, 12).map((item) => {
            const parsed = parseFeedbackComment(item.comment);
            return (
              <article className="feedback-wall-review" key={item.id}>
                <div className="feedback-wall-review-heading">
                  <strong>{item.visitorName || "Visitor"} · Token {tokenNumbers.get(String(item.tokenId)) || item.tokenNumber || `#${item.tokenId}`}</strong>
                  <span>{item.serviceName || serviceNames.get(String(item.serviceId)) || `Service #${item.serviceId}`}</span>
                  <span className="feedback-wall-review-rating">{item.rating} ★</span>
                </div>
                {parsed.tags.length > 0 && (
                  <div className="feedback-wall-tags">
                    {parsed.tags.map((tag) => <span className="badge badge-purple" key={tag}>{tag}</span>)}
                  </div>
                )}
                {parsed.comment && <p>{parsed.comment}</p>}
                <time>{item.createdAt ? new Date(item.createdAt).toLocaleString() : "Today"}</time>
              </article>
            );
          })}
        </div>
      ) : <p className="muted-text">No visitor reviews have been submitted today.</p>}
    </section>
  );
}
