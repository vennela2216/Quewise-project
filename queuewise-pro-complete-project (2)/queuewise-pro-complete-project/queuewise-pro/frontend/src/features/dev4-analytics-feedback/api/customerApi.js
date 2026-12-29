import httpClient from "../../../shared/api/httpClient.js";

export const customerApi = {
  async fetchAll() { const res = await httpClient.get("/customer/fetch"); return res.data; },
  async fetchVisitHistory(branchId) {
    const res = await httpClient.get("/api/admin/customers", {
      params: branchId ? { branchId } : undefined,
    });
    return res.data;
  },
  async create(payload) { const res = await httpClient.post("/customer/insert", payload); return res.data; },
  async update(id, payload) { const res = await httpClient.put(`/customer/update/${id}`, payload); return res.data; },
  async remove(id) { const res = await httpClient.delete(`/customer/delete/${id}`); return res.data; },
};
