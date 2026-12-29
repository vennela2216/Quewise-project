import axios from "axios";
import httpClient from "./httpClient.js";

const publicClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "",
});

export const announcementApi = {
  async get(orgCode) {
    const response = await publicClient.get(`/api/public/org/${encodeURIComponent(orgCode)}/announcement`);
    return response.data;
  },
  async publish(message) {
    const response = await httpClient.put("/api/admin/announcement", { message });
    return response.data;
  },
};
