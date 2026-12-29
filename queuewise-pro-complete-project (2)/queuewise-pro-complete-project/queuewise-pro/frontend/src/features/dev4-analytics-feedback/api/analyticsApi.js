import httpClient from "../../../shared/api/httpClient.js";

export const analyticsApi = {
  async dashboard(branchId, { period, date, month } = {}) {
    const res = await httpClient.get("/api/admin/analytics/dashboard", {
      params: { branchId, period, date, month },
    });
    return res.data;
  },
  async replay(branchId) {
    const res = await httpClient.get("/api/admin/analytics/replay", { params: { branchId } });
    return res.data;
  },
  async aiInsights(branchId) {
    const res = await httpClient.get("/api/admin/analytics/ai-insights", { params: { branchId } });
    return res.data;
  },
  async fetchAll() { const res = await httpClient.get("/analytics/fetch"); return res.data; },
  async create(payload) { const res = await httpClient.post("/analytics/insert", payload); return res.data; },
  async update(id, payload) { const res = await httpClient.put(`/analytics/update/${id}`, payload); return res.data; },
  async remove(id) { const res = await httpClient.delete(`/analytics/delete/${id}`); return res.data; },
};
