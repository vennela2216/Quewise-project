import httpClient from "../../../shared/api/httpClient.js";

export const predictionApi = {
  async calculateEta(tokenId, tenantId) {
    const res = await httpClient.get(`/api/wait-predictions/calculate/${tokenId}`, {
      params: { tenantId },
    });
    return res.data;
  },
};
