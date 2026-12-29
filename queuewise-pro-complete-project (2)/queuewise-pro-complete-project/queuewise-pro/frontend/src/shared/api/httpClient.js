import axios from "axios";
import { notifyToast } from "../utils/toastEvents.js";
import { getUser } from "../../features/dev1-auth-admin/utils/session.js";

const httpClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "",
  headers: {
    "Content-Type": "application/json",
  },
});

httpClient.interceptors.request.use((config) => {
  const headers = config.headers || {};
  const explicitHeader = Object.keys(headers)
    .some((key) => key.toLowerCase() === "x-tenant-id")
    || (typeof headers.has === "function" && headers.has("X-Tenant-Id"));
  const userTenantId = getUser()?.tenantId;

  if (!explicitHeader && userTenantId != null && userTenantId !== "") {
    if (typeof headers.set === "function") {
      headers.set("X-Tenant-Id", String(userTenantId));
    } else {
      headers["X-Tenant-Id"] = String(userTenantId);
    }
  }
  config.headers = headers;
  return config;
});

httpClient.interceptors.response.use(
  (response) => response,
  (error) => {
    notifyToast(getErrorMessage(error), "error");
    return Promise.reject(error);
  }
);

export function getErrorMessage(error) {
  if (error.response && error.response.data) {
    const data = error.response.data;
    if (typeof data === "string") return data;
    if (data.message) return data.message;
    if (data.error) return `${data.error} (${error.response.status})`;
  }
  return error.message || "Request failed. Make sure Spring Boot is running on port 8082.";
}

export default httpClient;
