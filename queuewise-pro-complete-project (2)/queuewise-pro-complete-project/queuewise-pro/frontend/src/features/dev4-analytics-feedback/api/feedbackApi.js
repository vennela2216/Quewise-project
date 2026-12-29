import httpClient from "../../../shared/api/httpClient.js";

export const feedbackApi = {
  async fetchAll() { const res = await httpClient.get("/feedback/fetch"); return res.data; },
  async fetchFeed(tenantId) {
    const config = tenantId ? { headers: { "X-Tenant-Id": String(tenantId) } } : undefined;
    const res = await httpClient.get("/feedback/feed", config);
    return res.data;
  },
  async create(payload, tenantId) {
    const config = tenantId ? { headers: { "X-Tenant-Id": String(tenantId) } } : undefined;
    const res = await httpClient.post("/feedback/insert", payload, config);
    return res.data;
  },
  async createForToken(tokenId, payload, tenantId) {
    const config = tenantId ? { headers: { "X-Tenant-Id": String(tenantId) } } : undefined;
    const res = await httpClient.post("/api/feedback", {
      ...payload,
      tokenId: payload.tokenId ?? tokenId,
    }, config);
    return res.data;
  },
  async update(id, payload) { const res = await httpClient.put(`/feedback/update/${id}`, payload); return res.data; },
  async remove(id) { const res = await httpClient.delete(`/feedback/delete/${id}`); return res.data; },
};
