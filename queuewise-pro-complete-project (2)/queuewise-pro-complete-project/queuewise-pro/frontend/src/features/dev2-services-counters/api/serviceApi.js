import httpClient from "../../../shared/api/httpClient.js";

export const serviceApi = {
  async fetchAll() {
    const res = await httpClient.get("/service/fetchall");
    return res.data;
  },
  async create(payload) {
    const res = await httpClient.post("/service/insert", payload);
    return res.data;
  },
  async update(id, payload) {
    const res = await httpClient.put(`/service/update/${id}`, payload);
    return res.data;
  },
  async remove(id) {
    const res = await httpClient.delete(`/service/delete/${id}`);
    return res.data;
  },
};
