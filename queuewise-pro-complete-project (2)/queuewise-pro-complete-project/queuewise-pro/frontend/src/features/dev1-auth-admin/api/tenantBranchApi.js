import httpClient from "../../../shared/api/httpClient.js";

export const tenantBranchApi = {
  async getTenants() {
    const res = await httpClient.get("/api/tenants");
    return res.data;
  },
  async createTenant(tenantData) {
    const res = await httpClient.post("/api/tenants", tenantData);
    return res.data;
  },
  async getBranchesByTenant(tenantId) {
    const res = await httpClient.get(`/api/tenants/${tenantId}/branches`);
    return res.data;
  },
  async createBranch(branchData) {
    const res = await httpClient.post("/api/branches", branchData);
    return res.data;
  },
  async updateBranchHours(branchId, hours, tenantId) {
    const res = await httpClient.patch(`/api/admin/branches/${branchId}/hours`, hours, {
      params: { tenantId },
    });
    return res.data;
  },
  async setBranchStatus(branchId, isActive, tenantId) {
    const res = await httpClient.patch(`/api/admin/branches/${branchId}/status`, { isActive }, {
      params: { tenantId },
    });
    return res.data;
  },
  async deleteBranch(branchId, tenantId) {
    const res = await httpClient.delete(`/api/admin/branches/${branchId}`, {
      params: { tenantId },
    });
    return res.data;
  },
  async getBranchQr(branchId) {
    const res = await httpClient.get(`/api/branches/${branchId}/qr`);
    return res.data;
  },
};
