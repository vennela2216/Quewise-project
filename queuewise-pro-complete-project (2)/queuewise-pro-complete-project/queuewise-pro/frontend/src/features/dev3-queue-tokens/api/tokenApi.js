import httpClient from "../../../shared/api/httpClient.js";

export const tokenApi = {
  async registerPublicCustomer(orgCode, payload) {
    const res = await httpClient.post(`/api/public/org/${encodeURIComponent(orgCode)}/customers`, {
      fullName: payload.fullName,
      phone: payload.phone,
      email: payload.email || undefined,
    });
    return res.data;
  },
  async bookOnline(orgCode, payload) {
    const res = await httpClient.post(`/api/public/org/${encodeURIComponent(orgCode)}/tokens`, {
      branchId: Number(payload.branchId),
      serviceId: Number(payload.serviceId),
      customerId: Number(payload.customerId),
      priorityTier: payload.priorityTier || "REGULAR",
      bookingDate: payload.bookingDate || undefined,
      email: payload.email || undefined,
    });
    return res.data;
  },
  async book(payload) {
    // Backend expects string map values in /api/public/tokens/book
    const stringPayload = {
      tenantId: String(payload.tenantId),
      branchId: String(payload.branchId),
      serviceId: String(payload.serviceId),
      customerId: String(payload.customerId),
      serviceCode: payload.serviceCode == null ? "" : String(payload.serviceCode).trim().toUpperCase(),
      source: payload.source || "ONLINE",
      priorityTier: payload.priorityTier || "REGULAR",
      bookingDate: payload.bookingDate || undefined,
    };
    const res = await httpClient.post("/api/public/tokens/book", stringPayload);
    return res.data;
  },
  async arrive(tokenId, tenantId, { qrToken, latitude, longitude } = {}) {
    const res = await httpClient.post(`/api/public/tokens/${tokenId}/arrive`, null, {
      params: { tenantId, qrToken, latitude, longitude },
    });
    return res.data;
  },
  async recover(payload) {
    const res = await httpClient.post("/api/public/tokens/recover", {
      tenantId: String(payload.tenantId),
      branchId: String(payload.branchId),
      tokenNumber: String(payload.tokenNumber).trim().toUpperCase(),
      recoveryPin: String(payload.recoveryPin).trim(),
    });
    return res.data;
  },
  async getToken(tokenId, tenantId) {
    const res = await httpClient.get(`/api/public/tokens/${tokenId}`, {
      params: { tenantId },
    });
    return res.data;
  },
  async fetchCustomerProfile({ tenantId, customerId, tokenId, recoveryPin }) {
    const res = await httpClient.get("/api/public/customers/profile", {
      params: { tenantId, customerId, tokenId },
      headers: { "X-Token-Recovery-Pin": recoveryPin },
    });
    return res.data;
  },
  async updateCustomerEmail({ tenantId, customerId, tokenId, recoveryPin, email }) {
    const res = await httpClient.put("/customer/profile/email", { email }, {
      params: { tenantId, customerId, tokenId },
      headers: {
        "X-Tenant-Id": String(tenantId),
        "X-Token-Recovery-Pin": recoveryPin,
      },
    });
    return res.data;
  },
  async fetchCustomerHistory({ tenantId, customerId, tokenId, recoveryPin, phone, email }) {
    const res = await httpClient.get("/api/public/customers/history", {
      params: { tenantId, customerId, tokenId, phone, email: email || undefined },
      headers: { "X-Token-Recovery-Pin": recoveryPin },
    });
    return res.data;
  },
  async verifyDocs(tokenId, tenantId, documents) {
    const res = await httpClient.post(`/api/public/tokens/${tokenId}/verify-docs`, {
      documents,
    }, {
      params: { tenantId },
    });
    return res.data;
  },
  async cancel(tokenId, tenantId, recoveryPin) {
    const res = await httpClient.post(`/api/public/tokens/${tokenId}/cancel`, { recoveryPin }, {
      params: { tenantId },
    });
    return res.data;
  },
  async restore(tokenId, tenantId, recoveryPin) {
    const res = await httpClient.post(`/api/public/tokens/${tokenId}/restore`, { recoveryPin }, {
      params: { tenantId },
    });
    return res.data;
  },
  async fetchAll() {
    const res = await httpClient.get("/tokens/fetch");
    return res.data;
  },
};
