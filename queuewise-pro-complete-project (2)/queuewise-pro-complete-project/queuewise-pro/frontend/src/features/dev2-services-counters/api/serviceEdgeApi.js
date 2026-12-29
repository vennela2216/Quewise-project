import httpClient from "../../../shared/api/httpClient.js";

export const serviceEdgeApi = {
  async fetchAll() {
    const res = await httpClient.get("/serviceedge/fetchall");
    return res.data;
  },
  async create(payload) {
    const res = await httpClient.post("/serviceedge/insert", payload);
    return res.data;
  },
  async update(id, payload) {
    const res = await httpClient.put(`/serviceedge/update/${id}`, payload);
    return res.data;
  },
  async remove(id) {
    const res = await httpClient.delete(`/serviceedge/delete/${id}`);
    return res.data;
  },
};
