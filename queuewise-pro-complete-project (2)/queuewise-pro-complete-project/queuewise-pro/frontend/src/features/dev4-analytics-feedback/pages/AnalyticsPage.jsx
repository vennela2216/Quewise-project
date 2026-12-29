import { useEffect, useState } from "react";
import { analyticsApi } from "../api/analyticsApi.js";
import { getUser } from "../../dev1-auth-admin/utils/session.js";
import { getErrorMessage } from "../../../shared/api/httpClient.js";
import { useQueueSocket } from "../../../shared/hooks/useQueueSocket.js";
import { feedbackApi } from "../api/feedbackApi.js";
import { queueApi } from "../../dev3-queue-tokens/api/queueApi.js";
import FeedbackWall from "../components/FeedbackWall.jsx";

export default function AnalyticsPage() {
  const user = getUser();
  const tenantId = user?.tenantId || 1;
  const branchId = user?.branchId || 1;
  const { lastUpdated, connected } = useQueueSocket(branchId, tenantId, 2500);
  const [metrics, setMetrics] = useState(null);
  const [feedback, setFeedback] = useState([]);
  const [queueTokens, setQueueTokens] = useState([]);
  const [error, setError] = useState("");
  const [period, setPeriod] = useState("TODAY");
  const [date, setDate] = useState("");
  const [month, setMonth] = useState("");

  async function loadAll() {
    setError("");
    try {
      const filters = date ? { date } : month ? { month } : { period };
      const [dashboard, reviews, liveQueue] = await Promise.all([
        analyticsApi.dashboard(branchId, filters),
        feedbackApi.fetchAll(),
        queueApi.getLiveQueue(branchId, tenantId),
      ]);
      setMetrics(dashboard);
      setFeedback(Array.isArray(reviews) ? reviews : []);
      setQueueTokens(liveQueue.tokens || []);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  useEffect(() => { loadAll(); }, [lastUpdated, period, date, month]);

  const totalIssued = metrics?.totalIssuedCount ?? metrics?.totalIssuedToday ?? 0;
  const completedToday = metrics?.completedCount ?? metrics?.completedToday ?? 0;
  const waiting = metrics?.activeWaitingCount ?? 0;
  const completionRate = metrics?.completionRatePct ?? completedToday * 100 / Math.max(1, totalIssued);
  const openCounters = metrics?.openCountersCount ?? 0;
  const hourlyHeatmap = metrics?.hourlyHeatmap || [];
  const maxHourlyCount = Math.max(1, ...hourlyHeatmap.map((hour) => Number(hour.tokenCount || 0)));
  const serviceBreakdown = metrics?.serviceBreakdown || [];
  const dailyTrend = metrics?.dailyTrend || [];
  const tokenHistory = metrics?.tokenHistory || [];
  const selectedPeriodLabel = date
    ? date
    : month
      ? month
      : ({
        TODAY: "Today",
        YESTERDAY: "Yesterday",
        LAST_7_DAYS: "Last 7 Days",
        THIS_MONTH: "This Month",
        ALL: "All Time",
      }[period] || period);

  function heatColor(value) {
    const ratio = Number(value || 0) / maxHourlyCount;
    if (ratio >= 0.75) return "heat-high";
    if (ratio >= 0.4) return "heat-medium";
    return "heat-low";
  }

  function formatHour(hour) {
    const hour12 = hour % 12 || 12;
    return `${String(hour12).padStart(2, "0")}:00 ${hour >= 12 ? "PM" : "AM"}`;
  }

  return (
    <div className="container analytics-page">
      <div className="page-header">
        <div>
          <span className="badge badge-purple">LIVE BUSINESS INTELLIGENCE</span>
          <h1 className="page-title">Queue Analytics</h1>
          <p className="page-subtitle">
            {connected ? "Live updates connected" : "Refreshing every 2.5 seconds"}
            {lastUpdated ? ` · Updated ${lastUpdated}` : ""}
          </p>
        </div>
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      <section className="card analytics-card period-filter-bar" aria-label="Analytics date range">
        <div className="period-filter-pills" role="group" aria-label="Quick analytics periods">
          {[
            ["TODAY", "Today"],
            ["YESTERDAY", "Yesterday"],
            ["LAST_7_DAYS", "Last 7 Days"],
            ["THIS_MONTH", "This Month"],
            ["ALL", "All Time"],
          ].map(([value, label]) => (
            <button
              type="button"
              key={value}
              className={`period-filter-pill ${!date && !month && period === value ? "active" : ""}`}
              aria-pressed={!date && !month && period === value}
              onClick={() => {
                setPeriod(value);
                setDate("");
                setMonth("");
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="form-group">
          <label htmlFor="analyticsMonth">Month</label>
          <input
            id="analyticsMonth"
            type="month"
            className="form-control"
            value={month}
            onChange={(event) => {
              setMonth(event.target.value);
              setDate("");
            }}
          />
        </div>
        <div className="form-group">
          <label htmlFor="analyticsDate">Date</label>
          <input
            id="analyticsDate"
            type="date"
            className="form-control"
            value={date}
            onChange={(event) => {
              setDate(event.target.value);
              setMonth("");
            }}
          />
        </div>
        <span className="muted-text">Showing {selectedPeriodLabel}</span>
      </section>

      <div className="analytics-overview-grid analytics-kpi-grid">
        <div className="analytics-kpi"><span>Tokens Issued</span><strong>{totalIssued}</strong></div>
        <div className="analytics-kpi"><span>Called</span><strong>{metrics?.calledCount ?? 0}</strong></div>
        <div className="analytics-kpi"><span>Completed</span><strong>{completedToday}</strong></div>
        <div className="analytics-kpi"><span>Currently Waiting</span><strong>{waiting}</strong></div>
        <div className="analytics-kpi"><span>Completion Rate</span><strong>{Number(completionRate).toFixed(1)}<small>%</small></strong></div>
        <div className="analytics-kpi"><span>Active Open Counters</span><strong>{openCounters}</strong></div>
        <div className="analytics-kpi"><span>Avg Service Time</span><strong>{Number(metrics?.averageServiceTimeMins || 0).toFixed(1)}<small> min</small></strong></div>
      </div>

      <section className="card analytics-card analytics-chart-card">
        <div className="card-header">
          <h2 className="card-title">Hourly Rush &amp; Congestion</h2>
          <div className="btn-row">
            <span className="badge badge-green">Low</span>
            <span className="badge badge-amber">Moderate</span>
            <span className="badge badge-red">Peak Rush</span>
          </div>
        </div>
        <div className="hourly-rush-chart" aria-label="Hourly token volume bar chart">
          {hourlyHeatmap.map((hour) => (
            <div className="hourly-rush-column" key={`bar-${hour.hour}`} title={`${formatHour(hour.hour)} — ${hour.tokenCount} tokens`}>
              <span>{hour.tokenCount}</span>
              <div><i className={heatColor(hour.tokenCount)} style={{ height: `${Math.max(4, Number(hour.tokenCount || 0) * 100 / maxHourlyCount)}%` }} /></div>
              <small>{formatHour(hour.hour)}</small>
            </div>
          ))}
        </div>
      </section>

      <section className="card analytics-card analytics-chart-card">
        <div className="card-header">
          <h2 className="card-title">Daily Historical Breakdown (Last 7 Days)</h2>
          <span className="muted-text">Issued · completed · average wait · CSAT</span>
        </div>
        {dailyTrend.length ? (
          <div className="table-responsive">
            <table className="data-table historical-log-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Issued</th>
                  <th>Completed</th>
                  <th>Completion Rate</th>
                  <th>Avg Wait</th>
                  <th>CSAT</th>
                </tr>
              </thead>
              <tbody>
                {dailyTrend.map((day) => (
                  <tr key={day.date}>
                    <td>{day.date}</td>
                    <td>{day.issuedCount}</td>
                    <td>{day.completedCount}</td>
                    <td>{Number(day.completionRatePct || 0).toFixed(1)}%</td>
                    <td>{Number(day.avgWaitMins || 0).toFixed(1)} min</td>
                    <td>{Number(day.csatAvgRating || 0).toFixed(2)} / 5</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="muted-text">No historical activity recorded in the last seven days.</p>}
      </section>

      <FeedbackWall
        title="Customer Sentiment & Live Feedback Wall"
        feedback={feedback}
        branchId={branchId}
        services={serviceBreakdown}
        queueTokens={queueTokens}
      />

      <section className="card analytics-card analytics-chart-card">
        <div className="card-header"><h2 className="card-title">Service Breakdown</h2><span className="muted-text">Token volume · average handling time · remaining capacity</span></div>
        {serviceBreakdown.length ? (
          <div className="service-breakdown-list">
            {serviceBreakdown.map((service) => {
              const capacity = Math.max(1, Number(service.dailyCapacity || 1));
              const remaining = Number(service.remainingCapacity ?? service.capacityRemaining ?? service.availableSlots ?? 0);
              const issued = Number(service.issuedToday ?? service.tokenCount ?? service.issuedCount ?? 0);
              const completed = Number(service.completedToday ?? service.completedCount ?? 0);
              return (
                <article className="service-breakdown-row" key={service.serviceId || service.serviceName}>
                  <div className="service-breakdown-heading">
                    <strong>{service.serviceName}</strong>
                    <span>{issued} issued · {completed} completed · {remaining} remaining</span>
                  </div>
                  <div className="service-capacity-track" aria-label={`${issued} of ${capacity} daily tokens issued`}>
                    <span style={{ width: `${Math.max(0, Math.min(100, issued * 100 / capacity))}%` }} />
                  </div>
                  <small>Issued {issued} / {capacity} daily capacity · {remaining} slots remaining</small>
                </article>
              );
            })}
          </div>
        ) : <p className="muted-text">No service activity recorded today.</p>}
      </section>

      <section className="card analytics-card analytics-chart-card">
        <div className="card-header">
          <h2 className="card-title">Token History</h2>
          <span className="muted-text">Recent tokens for {selectedPeriodLabel} · up to 100 records</span>
        </div>
        {tokenHistory.length ? (
          <div className="table-responsive">
            <table className="data-table historical-log-table">
              <thead>
                <tr>
                  <th>Token</th>
                  <th>Service</th>
                  <th>Source</th>
                  <th>Status</th>
                  <th>Issued</th>
                  <th>Called</th>
                  <th>Completed</th>
                  <th>Wait</th>
                  <th>Service Time</th>
                </tr>
              </thead>
              <tbody>
                {tokenHistory.map((token, index) => (
                  <tr key={`${token.tokenNumber || "token"}-${token.issuedAt || index}`}>
                    <td><strong>{token.tokenNumber || "—"}</strong></td>
                    <td>{token.serviceName || "—"}</td>
                    <td><span className="history-pill">{token.source || "—"}</span></td>
                    <td><span className="history-pill">{token.status || "—"}</span></td>
                    <td>{token.issuedAt ? new Date(token.issuedAt).toLocaleString() : "—"}</td>
                    <td>{token.calledAt ? new Date(token.calledAt).toLocaleString() : "—"}</td>
                    <td>{token.completedAt ? new Date(token.completedAt).toLocaleString() : "—"}</td>
                    <td>{token.waitMins == null ? "—" : `${Number(token.waitMins).toFixed(1)} min`}</td>
                    <td>{token.serviceMins == null ? "—" : `${Number(token.serviceMins).toFixed(1)} min`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="muted-text">No tokens found for this period.</p>}
      </section>
    </div>
  );
}
