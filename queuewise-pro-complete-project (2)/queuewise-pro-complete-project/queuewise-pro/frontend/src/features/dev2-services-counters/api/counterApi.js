import httpClient from "../../../shared/api/httpClient.js";

export const counterApi = {
  async fetchAll() {
    const res = await httpClient.get("/counter/fetchall");
    return res.data;
  },
  async create(payload) {
    const res = await httpClient.post("/counter/insert", payload);
    return res.data;
  },
  async update(id, payload) {
    const res = await httpClient.put(`/counter/update/${id}`, payload);
    return res.data;
  },
  async remove(id) {
    const res = await httpClient.delete(`/counter/delete/${id}`);
    return res.data;
  },
};
