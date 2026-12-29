import { useState, useEffect } from "react";
import { ArrowRight, Plus, RefreshCw, Trash2 } from "lucide-react";
import { serviceEdgeApi } from "../api/serviceEdgeApi.js";
import { serviceApi } from "../api/serviceApi.js";
import { getUser } from "../../dev1-auth-admin/utils/session.js";
import { getErrorMessage } from "../../../shared/api/httpClient.js";
import useActionStatus from "../../../shared/hooks/useActionStatus.js";
import { v2Api } from "../../../shared/api/v2Api.js";
import { useQueueSocket } from "../../../shared/hooks/useQueueSocket.js";

export default function ServiceRoutingPage() {
  const user = getUser();
  const tenantId = user?.tenantId || 1;

  const [services, setServices] = useState([]);
  const [edges, setEdges] = useState([]);
  const [graphNodes, setGraphNodes] = useState([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useActionStatus();
  const [routeResult, setRouteResult] = useState(null);
  const [form, setForm] = useState({
    branchId: String(user?.branchId || 1),
    fromServiceId: "",
    toServiceId: "",
    transitionWalkMins: 3,
    isMandatory: false,
  });
  const { lastUpdated: queueLastUpdated } = useQueueSocket(form.branchId, tenantId, 2500);

  async function loadData() {
    setError("");
    try {
      const [srvList, graph] = await Promise.all([
        serviceApi.fetchAll().catch(() => []),
        v2Api.routingGraph(Number(form.branchId), tenantId),
      ]);
      const tenantServices = Array.isArray(srvList)
        ? srvList.filter((item) => String(item.tenantId) === String(tenantId)
          && String(item.branchId) === String(form.branchId))
        : [];
      setServices(tenantServices);
      setEdges(Array.isArray(graph?.edges) ? graph.edges : []);
      setGraphNodes(Array.isArray(graph?.nodes) ? graph.nodes : []);
      if (tenantServices.length >= 2 && !form.fromServiceId) {
        setForm((prev) => ({
          ...prev,
          fromServiceId: String(tenantServices[0].id),
          toServiceId: String(tenantServices[1].id),
        }));
      }
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.branchId, queueLastUpdated]);

  function getServiceName(id) {
    const s = services.find((item) => String(item.id) === String(id));
    return s ? `${s.serviceName} (${s.serviceCode})` : `Service #${id}`;
  }

  const dagNodeSpacing = 240;
  const dagNodeWidth = 172;
  const dagSvgWidth = Math.max(620, 48 + graphNodes.length * dagNodeSpacing);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(""); setSuccess("");
    try {
      await serviceEdgeApi.create({
        tenantId,
        branchId: Number(form.branchId) || 1,
        fromServiceId: Number(form.fromServiceId),
        toServiceId: Number(form.toServiceId),
        transitionWalkMins: Number(form.transitionWalkMins) || 0,
        isMandatory: form.isMandatory,
      });
      const fromService = services.find((service) => String(service.id) === String(form.fromServiceId));
      const toService = services.find((service) => String(service.id) === String(form.toServiceId));
      setSuccess(`Workflow link added: ${fromService?.serviceCode || form.fromServiceId} → ${toService?.serviceCode || form.toServiceId} (${Number(form.transitionWalkMins)}m walk).`);
      await loadData();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleDelete(edge) {
    setError(""); setSuccess("");
    try {
      await serviceEdgeApi.remove(edge.id);
      setSuccess("Routing edge removed.");
      await loadData();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleTestRoute() {
    setError(""); setSuccess(""); setRouteResult(null);
    try {
      const result = await v2Api.optimalRoute(
        Number(form.branchId),
        Number(form.fromServiceId),
        Number(form.toServiceId),
        tenantId
      );
      setRouteResult(result);
      if (!result.reachable) setSuccess("No path exists between the selected services.");
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <span className="badge badge-indigo">ROUTING GRAPH</span>
          <h1 className="page-title">Service Routing Graph</h1>
          <p className="page-subtitle">Define multi-step service transitions and walking times between desks.</p>
        </div>
        <button type="button" className="btn btn-outline" onClick={loadData}>
          <RefreshCw size={15} /> Refresh
        </button>
      </div>


      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="card">
        <div className="card-header">
          <h2 className="card-title"><Plus size={18} /> Add Route Edge</h2>
        </div>
        <form onSubmit={handleSubmit} className="grid-4">
          <div className="form-group">
            <label>Branch ID</label>
            <input className="form-control" type="number" min="1" value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value, fromServiceId: "", toServiceId: "" })} required />
          </div>
          <div className="form-group">
            <label>From Service</label>
            <select className="form-control" value={form.fromServiceId} onChange={(e) => setForm({ ...form, fromServiceId: e.target.value })} required>
              <option value="">Select service</option>
              {services.map((s) => <option key={s.id} value={s.id}>{s.serviceName} ({s.serviceCode})</option>)}
            </select>
          </div>
          <div className="form-group">
            <label>To Service</label>
            <select className="form-control" value={form.toServiceId} onChange={(e) => setForm({ ...form, toServiceId: e.target.value })} required>
              <option value="">Select service</option>
              {services.map((s) => <option key={s.id} value={s.id}>{s.serviceName} ({s.serviceCode})</option>)}
            </select>
          </div>
          <div className="form-group">
            <label>Walk Time (mins)</label>
            <input className="form-control" type="number" min="0" value={form.transitionWalkMins} onChange={(e) => setForm({ ...form, transitionWalkMins: e.target.value })} required />
          </div>
          <div className="form-span-3">
            <label className="checkbox-row" style={{ marginTop: 0 }}>
              <input type="checkbox" checked={form.isMandatory} onChange={(e) => setForm({ ...form, isMandatory: e.target.checked })} />
              Mandatory Next Step
            </label>
          </div>
          <div>
            <button type="submit" className="btn btn-primary btn-full"><Plus size={16} /> Add Edge</button>
          </div>
        </form>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Test Optimal Route</h2>
        </div>
        <div className="grid-3">
          <div className="form-group">
            <label>From Service</label>
            <select className="form-control" value={form.fromServiceId} onChange={(event) => setForm({ ...form, fromServiceId: event.target.value })}>
              {services.map((service) => <option key={service.id} value={service.id}>{service.serviceName}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label>To Service</label>
            <select className="form-control" value={form.toServiceId} onChange={(event) => setForm({ ...form, toServiceId: event.target.value })}>
              {services.map((service) => <option key={service.id} value={service.id}>{service.serviceName}</option>)}
            </select>
          </div>
          <div style={{ display: "flex", alignItems: "flex-end", paddingBottom: 14 }}>
            <button type="button" className="btn btn-primary btn-full" onClick={handleTestRoute} disabled={!form.fromServiceId || !form.toServiceId}>Calculate Walk + Wait Path</button>
          </div>
        </div>
        {routeResult && (
          <div className="alert alert-info" style={{ flexDirection: "column", alignItems: "flex-start" }}>
            <strong>{routeResult.reachable ? `Estimated total: ${routeResult.totalEstimatedMins} minutes` : "No route found"}</strong>
            {routeResult.reachable && (
              <>
                <span>{routeResult.orderedServiceCodes.join(" → ")}</span>
                <span>
                  {routeResult.stepBreakdown.map((step) =>
                    `${step.serviceName}: ${step.liveWaitMins}m wait, ${step.openCounters} open counter${step.openCounters === 1 ? "" : "s"}${step.walkMins ? ` + ${step.walkMins}m walk` : ""}`
                  ).join(" → ")}
                </span>
              </>
            )}
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Routing DAG ({graphNodes.length} services)</h2>
        </div>
        {graphNodes.length === 0 ? (
          <p className="muted-text">No services available for this branch.</p>
        ) : (
          <div className="routing-dag-scroll">
            <svg
              className="routing-dag-svg"
              width={dagSvgWidth}
              height="270"
              viewBox={`0 0 ${dagSvgWidth} 270`}
              role="img"
              aria-label="Service routing graph with transitions, live waits, and open counters"
            >
              <defs>
                <marker id="routing-dag-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                  <path d="M0,0 L8,4 L0,8 z" fill="#2563eb" />
                </marker>
              </defs>
              {edges.map((edge, edgeIndex) => {
                const fromIndex = graphNodes.findIndex((node) => String(node.serviceId) === String(edge.fromServiceId));
                const toIndex = graphNodes.findIndex((node) => String(node.serviceId) === String(edge.toServiceId));
                if (fromIndex < 0 || toIndex < 0) return null;
                const sourceX = 24 + fromIndex * dagNodeSpacing;
                const targetX = 24 + toIndex * dagNodeSpacing;
                const forward = fromIndex < toIndex;
                const startX = sourceX + (forward ? dagNodeWidth : 0);
                const endX = targetX + (forward ? 0 : dagNodeWidth);
                const curveY = forward ? 34 + (edgeIndex % 3) * 12 : 226 - (edgeIndex % 3) * 12;
                const target = graphNodes[toIndex];
                const walkMins = edge.transitionWalkMins ?? 2;
                return (
                  <g key={edge.id}>
                    <path
                      d={`M ${startX} 143 Q ${(startX + endX) / 2} ${curveY} ${endX} 143`}
                      fill="none"
                      stroke="#2563eb"
                      strokeWidth="2"
                      markerEnd="url(#routing-dag-arrow)"
                    />
                    <text x={(startX + endX) / 2} y={forward ? curveY - 4 : curveY + 16} textAnchor="middle" className="routing-dag-edge-label">
                      {walkMins}m walk · {target.liveWaitMins ?? 0}m wait
                    </text>
                  </g>
                );
              })}
              {graphNodes.map((node, index) => {
                const x = 24 + index * dagNodeSpacing;
                return (
                  <g key={node.serviceId}>
                    <rect x={x} y="98" width={dagNodeWidth} height="90" rx="12" className="routing-dag-node" />
                    <text x={x + 12} y="124" className="routing-dag-code">{node.serviceCode}</text>
                    <text x={x + 12} y="146" className="routing-dag-name">{node.serviceName}</text>
                    <text x={x + 12} y="169" className="routing-dag-metrics">
                      {node.liveWaitMins ?? 0}m wait · {node.openCounters ?? 0} open
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Configured Transitions ({edges.length})</h2>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>ID</th><th>Route</th><th>Walk Time</th><th>Type</th><th>Action</th></tr>
            </thead>
            <tbody>
              {edges.length === 0 ? (
                <tr><td colSpan="5" className="text-center muted-text">No routing edges defined yet.</td></tr>
              ) : edges.map((edge) => (
                <tr key={edge.id}>
                  <td>{edge.id}</td>
                  <td>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
                      {getServiceName(edge.fromServiceId)} <ArrowRight size={14} color="#2563eb" /> {getServiceName(edge.toServiceId)}
                    </span>
                  </td>
                  <td>{edge.transitionWalkMins} min walk</td>
                  <td><span className={edge.isMandatory ? "badge badge-amber" : "badge badge-slate"}>{edge.isMandatory ? "Mandatory" : "Optional"}</span></td>
                  <td>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDelete(edge)}>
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
