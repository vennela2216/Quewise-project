import httpClient from "../../../shared/api/httpClient.js";

export const queueApi = {
  async getLiveQueue(branchId, tenantId, tokenId) {
    const res = await httpClient.get(`/api/queue/branch/${branchId}/live`, {
      params: { tenantId, tokenId },
    });
    return res.data;
  },
  async resetToday(branchId) {
    const res = await httpClient.post("/api/admin/queue/reset-today", null, {
      params: { branchId },
    });
    return res.data;
  },
};
