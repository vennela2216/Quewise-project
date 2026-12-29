const PROFILE_PREFIX = "qw_customer_profile_";

export function customerProfileKey(orgCode) {
  return `${PROFILE_PREFIX}${String(orgCode || "visitor").toUpperCase()}`;
}

export function readCustomerProfile(orgCode) {
  try {
    const profile = JSON.parse(localStorage.getItem(customerProfileKey(orgCode)) || "null");
    return profile?.customerId && profile?.phone ? profile : null;
  } catch {
    return null;
  }
}

export function getSavedCustomerOrgCode() {
  try {
    const activeOrgCode = localStorage.getItem("qw_active_org_code");
    if (activeOrgCode) return activeOrgCode;
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key?.startsWith("qw_customer_ticket_") && !key?.startsWith(PROFILE_PREFIX)) continue;
      const saved = JSON.parse(localStorage.getItem(key) || "null");
      if (saved?.orgCode && !isStaffWalkInTicket(saved)) return saved.orgCode;
    }
  } catch {
    return "";
  }
  return "";
}

export function saveCustomerProfile(orgCode, profile) {
  const normalizedOrgCode = String(orgCode || profile?.orgCode || "").trim().toUpperCase();
  if (!normalizedOrgCode || !profile?.customerId || !profile?.phone) return null;
  const savedProfile = {
    customerId: profile.customerId,
    fullName: profile.fullName || "",
    phone: profile.phone,
    email: profile.email || "",
    orgCode: normalizedOrgCode,
    tenantId: profile.tenantId || null,
    proofTokenId: profile.proofTokenId || null,
    proofRecoveryPin: profile.proofRecoveryPin || "",
  };
  localStorage.setItem(customerProfileKey(normalizedOrgCode), JSON.stringify(savedProfile));
  localStorage.setItem("qw_active_org_code", normalizedOrgCode);
  return savedProfile;
}

export function isStaffWalkInTicket(ticket) {
  return ["WALK_IN", "OFFLINE_SYNC"].includes(String(ticket?.source || "").toUpperCase());
}
