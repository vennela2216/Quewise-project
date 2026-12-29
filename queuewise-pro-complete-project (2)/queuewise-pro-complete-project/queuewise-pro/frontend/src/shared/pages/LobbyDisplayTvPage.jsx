import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { Volume2, VolumeX } from "lucide-react";
import { tenantBranchApi } from "../../features/dev1-auth-admin/api/tenantBranchApi.js";
import { getUser } from "../../features/dev1-auth-admin/utils/session.js";
import { useQueueSocket } from "../hooks/useQueueSocket.js";
import StatusBadge from "../components/StatusBadge.jsx";
import EmergencyAnnouncementBanner from "../components/EmergencyAnnouncementBanner.jsx";

function maskName(name) {
  if (!name) return "";
  const [first, ...rest] = name.trim().split(/\s+/);
  return rest.length ? `${first} ${rest[0][0]}.` : first;
}

export default function LobbyDisplayTvPage() {
  const user = getUser();
  const { orgCode: routeOrgCode } = useParams();
  const [tenantId, setTenantId] = useState(user?.tenantId || 1);
  const [branchId, setBranchId] = useState(user?.branchId || "");
  const [orgCode, setOrgCode] = useState(routeOrgCode || user?.orgCode || "");
  const [qrToken, setQrToken] = useState("");
  const [qrError, setQrError] = useState("");
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const lastAnnouncedRef = useRef("");
  const { data: queueData, lastUpdated, error, connected } = useQueueSocket(branchId, tenantId, 2500);

  useEffect(() => {
    let active = true;
    async function resolveVenue() {
      if (!routeOrgCode) return;
      try {
        const tenants = await tenantBranchApi.getTenants();
        const tenant = tenants.find((item) => item.orgCode?.toUpperCase() === routeOrgCode.toUpperCase());
        if (!tenant) {
          setQrError(`No organization found with code "${routeOrgCode}".`);
          return;
        }
        const branches = await tenantBranchApi.getBranchesByTenant(tenant.id);
        if (!active) return;
        setTenantId(tenant.id);
        setOrgCode(tenant.orgCode);
        const branch = branches.find((item) => item.isActive !== false);
        if (branch) setBranchId(String(branch.id));
      } catch (loadError) {
        if (active) setQrError(loadError?.message || "Unable to load venue display details.");
      }
    }
    resolveVenue();
    return () => { active = false; };
  }, [routeOrgCode]);

  useEffect(() => {
    if (!branchId) return undefined;
    let active = true;
    async function loadQr() {
      try {
        const response = await tenantBranchApi.getBranchQr(branchId);
        if (active) {
          setQrToken(response.qrToken);
          setQrError("");
        }
      } catch (loadError) {
        if (active) setQrError(loadError?.message || "Unable to refresh the lobby QR code.");
      }
    }
    loadQr();
    const timer = window.setInterval(loadQr, 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [branchId]);

  useEffect(() => {
    let lock;
    let cancelled = false;
    async function requestWakeLock() {
      if (!navigator.wakeLock?.request || document.visibilityState !== "visible") return;
      try {
        lock = await navigator.wakeLock.request("screen");
        if (cancelled) {
          await lock.release();
        } else {
          setWakeLockActive(true);
          lock.addEventListener("release", () => setWakeLockActive(false), { once: true });
        }
      } catch {
        setWakeLockActive(false);
      }
    }
    function handleVisibilityChange() {
      if (document.visibilityState === "visible") requestWakeLock();
      else if (lock) lock.release();
    }
    requestWakeLock();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (lock) lock.release();
    };
  }, []);

  const nowServing = (queueData.tokens || []).filter((token) => token.status === "CALLED" || token.status === "IN_SERVICE");
  const upNext = (queueData.tokens || []).filter((token) => token.status === "READY").slice(0, 6);
  const lobbyUrl = qrToken && orgCode
    ? `${window.location.origin}/org/${encodeURIComponent(orgCode)}?branchId=${encodeURIComponent(branchId)}&qr=${encodeURIComponent(qrToken)}`
    : "";

  useEffect(() => {
    const active = nowServing.find((token) => token.status === "CALLED");
    if (!voiceEnabled || !active || active.tokenNumber === lastAnnouncedRef.current
        || !("speechSynthesis" in window) || typeof window.SpeechSynthesisUtterance !== "function") return;
    lastAnnouncedRef.current = active.tokenNumber;
    const counterLabel = active.counterLabel
      || (active.counterId ? `Counter ${active.counterId}` : "the service counter");
    const announcement = new window.SpeechSynthesisUtterance(
      `Token ${active.tokenNumber}, please proceed to ${counterLabel}`
    );
    announcement.rate = 0.9;
    window.speechSynthesis.speak(announcement);
  }, [nowServing, voiceEnabled]);

  function toggleVoice() {
    setVoiceEnabled((enabled) => {
      if (enabled && "speechSynthesis" in window) window.speechSynthesis.cancel();
      return !enabled;
    });
  }

  return (
    <div style={{ minHeight: "calc(100vh - 120px)", background: "linear-gradient(135deg, #13112c 0%, #1e1b4b 60%, #312e81 100%)", color: "#fff", padding: "32px 28px" }}>
      <div style={{ maxWidth: 1400, margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 28 }}>
          <div>
            <span className="badge" style={{ background: "rgba(16,185,129,0.22)", color: "#6ee7b7" }}>LIVE LOBBY DISPLAY</span>
            <h1 style={{ margin: "8px 0 0", fontSize: 34, fontWeight: 800 }}>{orgCode || "QueueWise Pro"} Lobby</h1>
            <p style={{ margin: "4px 0 0", color: "#cbd5e1" }}>
              {connected ? "STOMP live updates" : "10-second refresh fallback"}{lastUpdated ? ` • Updated ${lastUpdated}` : ""}
              {wakeLockActive ? " • Screen awake" : ""}
            </p>
          </div>
          <div className="btn-row">
            <button type="button" className={voiceEnabled ? "btn btn-success btn-sm" : "btn btn-outline btn-sm"} onClick={toggleVoice}>
              {voiceEnabled ? <><Volume2 size={15} /> Voice On</> : <><VolumeX size={15} /> Voice Muted</>}
            </button>
          </div>
        </div>

        {(error || qrError) && <div className="alert alert-error">{error || qrError}</div>}
        <EmergencyAnnouncementBanner orgCode={orgCode} dark />

        <div className="grid-2">
          <div style={{ background: "rgba(255,255,255,0.08)", borderRadius: 20, padding: 28, border: "1px solid rgba(255,255,255,0.14)" }}>
            <h2 style={{ margin: "0 0 18px", fontSize: 18, color: "#c7d2fe" }}>NOW SERVING</h2>
            {nowServing.length === 0 ? (
              <p style={{ fontSize: 20, color: "#cbd5e1", padding: "30px 0" }}>Waiting for next call…</p>
            ) : (
              <div style={{ display: "grid", gap: 14 }}>
                {nowServing.map((token) => (
                  <div key={token.id} style={{ background: "linear-gradient(135deg, #4f46e5, #ff6b57)", borderRadius: 16, padding: "20px 24px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, opacity: 0.9 }}>COUNTER {token.counterId ?? "—"}</div>
                      <div style={{ fontSize: 44, fontWeight: 800, letterSpacing: "0.04em" }}>{token.tokenNumber}</div>
                    </div>
                    <StatusBadge status={token.status} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{ background: "rgba(255,255,255,0.06)", borderRadius: 20, padding: 28, border: "1px solid rgba(255,255,255,0.12)" }}>
            <h2 style={{ margin: "0 0 18px", fontSize: 18, color: "#c7d2fe" }}>UP NEXT</h2>
            {upNext.length === 0 ? (
              <p style={{ fontSize: 18, color: "#cbd5e1", padding: "30px 0" }}>No waiting tokens right now.</p>
            ) : (
              <div style={{ display: "grid", gap: 10 }}>
                {upNext.map((token, index) => (
                  <div key={token.id} style={{ background: "rgba(255,255,255,0.08)", borderRadius: 12, padding: "14px 18px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: 20, fontWeight: 800 }}>
                      #{index + 1} &nbsp; {token.tokenNumber}
                      {token.visitorNameMasked && <small style={{ display: "block", color: "#cbd5e1", fontWeight: 500 }}>{maskName(token.visitorNameMasked)}</small>}
                    </span>
                    <StatusBadge status={token.priorityTier} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <section style={{ marginTop: 22, background: "rgba(255,255,255,0.08)", borderRadius: 20, padding: 24, textAlign: "center" }}>
          <h2 style={{ margin: "0 0 6px", color: "#c7d2fe" }}>5-MINUTE ARRIVAL QR</h2>
          <p style={{ marginTop: 0, color: "#cbd5e1" }}>Refreshes every 30 seconds. Scan at the venue to join and verify arrival.</p>
          {lobbyUrl ? <QRCodeSVG value={lobbyUrl} size={190} bgColor="#ffffff" fgColor="#161433" /> : <p>{branchId ? "Loading rotating QR…" : "Loading venue…"}</p>}
        </section>
      </div>
    </div>
  );
}
