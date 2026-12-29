import httpClient from "../../../shared/api/httpClient.js";

export const dispatchApi = {
  async callNext(counterId, tenantId, branchId, serviceId) {
    const res = await httpClient.post(`/api/staff/counters/${counterId}/call-next`, null, {
      params: { tenantId, branchId, serviceId },
    });
    return res.data;
  },
  async startService(tokenId, tenantId) {
    const res = await httpClient.post(`/api/staff/tokens/${tokenId}/start`, null, {
      params: { tenantId },
    });
    return res.data;
  },
  async completeService(tokenId, tenantId) {
    const res = await httpClient.post(`/api/staff/tokens/${tokenId}/complete`, null, {
      params: { tenantId },
    });
    return res.data;
  },
};
