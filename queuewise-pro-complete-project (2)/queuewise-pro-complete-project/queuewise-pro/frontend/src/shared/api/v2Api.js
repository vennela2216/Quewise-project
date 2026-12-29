import httpClient from "./httpClient.js";

const tenantConfig = (tenantId) => tenantId
  ? { headers: { "X-Tenant-Id": String(tenantId) } }
  : {};

export const v2Api = {
  async registerOrg(payload) {
    const res = await httpClient.post("/api/v2/auth/register-org", payload);
    return res.data;
  },
  async optimalRoute(branchId, fromServiceId, toServiceId, tenantId) {
    const res = await httpClient.get("/api/v2/routing/optimal", {
      params: { branchId, fromServiceId, toServiceId },
      ...tenantConfig(tenantId),
    });
    return res.data;
  },
  async routingGraph(branchId, tenantId) {
    const res = await httpClient.get("/api/v2/routing/graph", {
      params: { branchId },
      ...tenantConfig(tenantId),
    });
    return res.data;
  },
  async setRoamLock(tokenId, returnTravelMins, locked, tenantId) {
    const res = await httpClient.patch(`/api/v2/tokens/${tokenId}/roam-lock`, null, {
      params: { returnTravelMins, locked },
      ...tenantConfig(tenantId),
    });
    return res.data;
  },
  async snooze(tokenId, tenantId) {
    const res = await httpClient.post(`/api/v2/tokens/${tokenId}/snooze`, null, tenantConfig(tenantId));
    return res.data;
  },
  async noShowGrace(tokenId, tenantId) {
    const res = await httpClient.post(`/api/v2/tokens/${tokenId}/no-show-grace`, null, tenantConfig(tenantId));
    return res.data;
  },
  async deferNotArrived(tokenId, tenantId) {
    const res = await httpClient.post(
      `/api/v2/staff/tokens/${tokenId}/defer-not-arrived`,
      null,
      tenantConfig(tenantId)
    );
    return res.data;
  },
  async recoverMissed(tokenId, tenantId) {
    const res = await httpClient.post(`/api/v2/tokens/${tokenId}/recover-missed`, null, tenantConfig(tenantId));
    return res.data;
  },
  async transfer(tokenId, toServiceId, tenantId) {
    const res = await httpClient.post(`/api/v2/tokens/${tokenId}/transfer`, null, {
      params: { toServiceId },
      ...tenantConfig(tenantId),
    });
    return res.data;
  },
  async escalate(tokenId, reason, tenantId) {
    const res = await httpClient.post(`/api/v2/tokens/${tokenId}/escalate`, null, {
      params: { reason },
      ...tenantConfig(tenantId),
    });
    return res.data;
  },
  async verifyPriority(tokenId, verified, tier, tenantId) {
    const res = await httpClient.post(`/api/v2/tokens/${tokenId}/verify-priority`, null, {
      params: { verified, tier },
      ...tenantConfig(tenantId),
    });
    return res.data;
  },
  async undoComplete(tokenId, tenantId) {
    const res = await httpClient.post(`/api/v2/tokens/${tokenId}/undo-complete`, null, tenantConfig(tenantId));
    return res.data;
  },
  async openShift(counterId, branchId, serviceId, tenantId) {
    const res = await httpClient.post(`/api/v2/counters/${counterId}/open-shift`, null, {
      params: { branchId, serviceId },
      ...tenantConfig(tenantId),
    });
    return res.data;
  },
  async holdNext(counterId, branchId, seconds = 60, tenantId) {
    const res = await httpClient.post(`/api/v2/counters/${counterId}/hold-next`, null, {
      params: { branchId, seconds },
      ...tenantConfig(tenantId),
    });
    return res.data;
  },
  async counterBufferStatus(counterId, branchId, tenantId) {
    const res = await httpClient.get(`/api/v2/counters/${counterId}/buffer-status`, {
      params: { branchId },
      ...tenantConfig(tenantId),
    });
    return res.data;
  },
  async changeCounterBreak(counterId, status, tenantId) {
    const res = await httpClient.patch(`/api/v2/counters/${counterId}/break`, null, {
      params: { status },
      ...tenantConfig(tenantId),
    });
    return res.data;
  },
  async completeAutoDispatch(tokenId, tenantId) {
    const res = await httpClient.post(`/api/v2/tokens/${tokenId}/complete-auto-dispatch`, null, tenantConfig(tenantId));
    return res.data;
  },
  async verifyArrival(tokenId, tenantId, { qrToken, latitude, longitude }) {
    const res = await httpClient.post(`/api/v2/tokens/${tokenId}/verify-arrival`, null, {
      params: { qrToken, latitude, longitude },
      ...tenantConfig(tenantId),
    });
    return res.data;
  },
  async syncOffline(batch) {
    const res = await httpClient.post("/api/v2/tokens/sync-offline", batch, tenantConfig(batch[0]?.tenantId));
    return res.data;
  },
  async replay(branchId, tenantId) {
    const res = await httpClient.get("/api/v2/analytics/replay", {
      params: { branchId },
      ...tenantConfig(tenantId),
    });
    return res.data;
  },
  async aiInsights(branchId, tenantId) {
    const res = await httpClient.get("/api/v2/analytics/ai-insights", {
      params: { branchId },
      ...tenantConfig(tenantId),
    });
    return res.data;
  },
  async updatePolicies(params, tenantId) {
    const res = await httpClient.patch("/api/v2/tenant/policies", null, {
      params,
      ...tenantConfig(tenantId),
    });
    return res.data;
  },
  async pushSubscribe(payload) {
    const res = await httpClient.post("/api/v2/notifications/push-subscribe", payload);
    return res.data;
  },
};
