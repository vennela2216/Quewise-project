import httpClient from "../../../shared/api/httpClient.js";

export const authApi = {
  async login(email, password) {
    const res = await httpClient.post("/api/auth/login", null, { params: { email, password } });
    return res.data;
  },
  async register(userData) {
    const res = await httpClient.post("/api/auth/register", userData);
    return res.data;
  },
  async getUsersByTenant(tenantId) {
    const res = await httpClient.get(`/api/auth/tenants/${tenantId}/users`);
    return res.data;
  },
  async deleteStaff(staffId, tenantId) {
    const res = await httpClient.delete(`/api/admin/staff/${staffId}`, {
      params: { tenantId },
    });
    return res.data;
  },
  async forgotPassword(email) {
    const res = await httpClient.post("/api/auth/forgot-password", null, { params: { email } });
    return res.data;
  },
  async resetPassword(token, newPassword) {
    const res = await httpClient.post("/api/auth/reset-password", null, { params: { token, newPassword } });
    return res.data;
  },
};
