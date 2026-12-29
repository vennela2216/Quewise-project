import httpClient from "../../../shared/api/httpClient.js";

export const readinessApi = {
  async fetchAll() {
    const res = await httpClient.get("/tokenreadiness/fetchall");
    return res.data;
  },
  async create(payload) {
    const res = await httpClient.post("/tokenreadiness/insert", payload);
    return res.data;
  },
  async update(id, payload) {
    const res = await httpClient.put(`/tokenreadiness/update/${id}`, payload);
    return res.data;
  },
  async remove(id) {
    const res = await httpClient.delete(`/tokenreadiness/delete/${id}`);
    return res.data;
  },
};
