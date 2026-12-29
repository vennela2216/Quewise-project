import httpClient from "../../../shared/api/httpClient.js";

export const notificationApi = {
  async fetchAll() { const res = await httpClient.get("/notification/fetch"); return res.data; },
  async create(payload) { const res = await httpClient.post("/notification/insert", payload); return res.data; },
  async update(id, payload) { const res = await httpClient.put(`/notification/update/${id}`, payload); return res.data; },
  async remove(id) { const res = await httpClient.delete(`/notification/delete/${id}`); return res.data; },
};
