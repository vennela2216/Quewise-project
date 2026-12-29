const STORAGE_KEY = "qw_user";

function normalizeUser(user) {
  return {
    userId: user.userId ?? user.id ?? null,
    tenantId: user.tenantId ?? user.tenant?.id ?? null,
    branchId: user.branchId ?? user.branch?.id ?? null,
    orgCode: user.orgCode ?? user.tenant?.orgCode ?? "",
    role: user.role ?? "",
    fullName: user.fullName ?? "",
    email: user.email ?? "",
  };
}

export function saveUser(user) {
  const session = normalizeUser(user);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  return session;
}

export function getUser() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const user = JSON.parse(raw);
    return user && typeof user === "object" ? normalizeUser(user) : null;
  } catch {
    return null;
  }
}

export function logout() {
  localStorage.removeItem(STORAGE_KEY);
}
