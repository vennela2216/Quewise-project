import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { CheckCircle2, Clock, Copy, Printer, Ticket } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { tokenApi } from "../api/tokenApi.js";
import { predictionApi } from "../api/predictionApi.js";
import { serviceApi } from "../../dev2-services-counters/api/serviceApi.js";
import { tenantBranchApi } from "../../dev1-auth-admin/api/tenantBranchApi.js";
import { getUser } from "../../dev1-auth-admin/utils/session.js";
import { getErrorMessage } from "../../../shared/api/httpClient.js";
import useActionStatus from "../../../shared/hooks/useActionStatus.js";
import { notifyToast } from "../../../shared/utils/toastEvents.js";
import { useQueueSocket } from "../../../shared/hooks/useQueueSocket.js";
import { v2Api } from "../../../shared/api/v2Api.js";
import { getOfflineTokens, queueOfflineToken, removeOfflineTokens } from "../../../shared/utils/offlineIndexedDb.js";
import { validateForm } from "../../../shared/utils/formValidation.js";
import StatusBadge from "../../../shared/components/StatusBadge.jsx";
import EmergencyAnnouncementBanner from "../../../shared/components/EmergencyAnnouncementBanner.jsx";
import { saveCustomerProfile } from "../utils/customerProfile.js";

function localDateValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addLocalDays(dateValue, days) {
  const date = new Date(`${dateValue}T00:00:00`);
  date.setDate(date.getDate() + days);
  return localDateValue(date);
}

function formatVisitDate(dateValue, todayValue) {
  if (dateValue === todayValue) return `Today — ${dateValue}`;
  if (dateValue === addLocalDays(todayValue, 1)) return `Tomorrow — ${dateValue}`;
  return dateValue;
}

function formatOfflineWalkInTokenNumber(localTokenNo) {
  const tokenNumber = String(localTokenNo || "OFFLINE");
  if (/-[OW]\d+$/i.test(tokenNumber)) return tokenNumber;
  return tokenNumber.replace(/-(\d+)$/, "-W$1");
}

function predictionWindowLabel(prediction, visitDate, todayDate, service, branch) {
  if (!prediction) return "";
  let anchor;
  if (prediction.calculatedAt) {
    anchor = new Date(prediction.calculatedAt);
  } else {
    const isTomorrow = visitDate !== todayDate;
    const serviceOpen = service?.serviceOpenTime?.slice(0, 5)
      || branch?.openTime?.slice(0, 5)
      || "09:00";
    anchor = isTomorrow ? new Date(`${visitDate}T${serviceOpen}:00`) : new Date();
  }
  if (Number.isNaN(anchor.getTime())) return "";
  const start = new Date(anchor.getTime() + Number(prediction.windowStartMinutes || 0) * 60000);
  const end = new Date(anchor.getTime() + Number(prediction.windowEndMinutes || 0) * 60000);
  const clock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
  return `${clock.format(start)} – ${clock.format(end)}`;
}

const ETA_POLLING_STATUSES = new Set([
  "BOOKED", "READY", "HOLD_DOCS", "RECOVERY_QUEUED",
  "CALLED", "SERVING", "IN_SERVICE",
]);

function isStaleTicketError(error) {
  return [404, 410].includes(error?.response?.status);
}

export default function BookingPage({ mode: routeMode }) {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { orgCode: routeOrgCode } = useParams();
  const user = getUser();
  const initialTenantId = Number(searchParams.get("tenantId")) || user?.tenantId || 1;
  const orgCode = routeOrgCode || searchParams.get("org") || user?.orgCode || "";
  const isReceptionKiosk = routeMode === "RECEPTION"
    || routeMode === "WALK_IN"
    || location.pathname === "/admin/reception"
    || location.pathname === "/staff/walk-in";
  const receptionTicketKey = `qw_reception_ticket_${orgCode.toUpperCase() || initialTenantId}`;
  const customerTicketKey = `qw_customer_ticket_${orgCode.toUpperCase() || initialTenantId}`;
  const ticketStorageKey = isReceptionKiosk
    ? receptionTicketKey
    : customerTicketKey;
  const initialTicket = (() => {
    try {
      return JSON.parse(localStorage.getItem(ticketStorageKey) || "null");
    } catch {
      return null;
    }
  })();

  const [tenantId, setTenantId] = useState(initialTenantId);
  const [tenants, setTenants] = useState([]);
  const [branches, setBranches] = useState([]);
  const [services, setServices] = useState([]);

  const [branchId, setBranchId] = useState(searchParams.get("branchId") || "");
  const [serviceId, setServiceId] = useState("");
  const [visitDate, setVisitDate] = useState(() => localDateValue(new Date()));
  const [customerId, setCustomerId] = useState("1");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [specialAssistance, setSpecialAssistance] = useState(false);
  const [assistanceTier, setAssistanceTier] = useState("SENIOR_CITIZEN");
  const [existingActiveTicket, setExistingActiveTicket] = useState(null);
  const source = isReceptionKiosk ? "WALK_IN" : "ONLINE";

  const [ticket, setTicket] = useState(initialTicket);
  const ticketRef = useRef(ticket);
  ticketRef.current = ticket;
  const [eta, setEta] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useActionStatus();
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [syncMessage, setSyncMessage] = useState("");
  const [arrivalQr, setArrivalQr] = useState(searchParams.get("qr") || "");
  const { data: liveQueue, connected: queueConnected } = useQueueSocket(branchId, tenantId, 2500, ticket?.id);

  useEffect(() => {
    tenantBranchApi.getTenants().then((data) => {
      if (Array.isArray(data)) {
        setTenants(data);
        if (orgCode) {
          const tenant = data.find((item) => item.orgCode?.toUpperCase() === orgCode.toUpperCase());
          if (tenant) {
            setTenantId(tenant.id);
          } else {
            setError(`No organization found with code "${orgCode}".`);
          }
        }
      }
    }).catch(() => {});
    serviceApi.fetchAll().then((data) => {
      if (Array.isArray(data)) setServices(data);
    }).catch(() => {});
  }, [orgCode]);

  useEffect(() => {
    if (!isReceptionKiosk && orgCode) {
      localStorage.setItem("qw_last_org_code", orgCode.toUpperCase());
    }
  }, [orgCode, isReceptionKiosk]);

  useEffect(() => {
    let active = true;
    async function refreshServices() {
      try {
        const data = await serviceApi.fetchAll();
        if (active && Array.isArray(data)) setServices(data);
      } catch (requestError) {
        if (active) setError(getErrorMessage(requestError));
      }
    }
    refreshServices();
    const timer = window.setInterval(refreshServices, 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [tenantId, branchId]);

  useEffect(() => {
    function handleOffline() {
      setIsOnline(false);
    }
    function handleOnline() {
      setIsOnline(true);
      syncPendingOffline();
    }
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    if (navigator.onLine) syncPendingOffline();
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
    // syncPendingOffline reads the current tenant/branch scope.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId, branchId]);

  useEffect(() => {
    tenantBranchApi.getBranchesByTenant(tenantId).then((list) => {
      const arr = Array.isArray(list) ? list.filter((branch) => branch.isActive !== false) : [];
      setBranches(arr);
      if (arr.length > 0 && !arr.some((b) => String(b.id) === String(branchId))) {
        setBranchId(String(arr[0].id));
      }
    }).catch(() => setBranches([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId]);

  const tenantServices = services.filter(
    (s) => s.tenantId === Number(tenantId)
      && s.branchId === Number(branchId)
      && s.isActive !== false
  );
  const displayedServices = tenantServices;
  const selectedService = displayedServices.find((service) => String(service.id) === String(serviceId));
  const currentTenant = tenants.find((item) => Number(item.id) === Number(tenantId));
  const selectedBranch = branches.find((branch) => String(branch.id) === String(branchId));
  const todayDate = localDateValue(new Date());
  const tomorrowDate = addLocalDays(todayDate, 1);
  const ticketVisitDate = ticket?.bookingDate || ticket?.issuedAt?.slice(0, 10) || visitDate;
  const ticketVisitDateLabel = formatVisitDate(ticketVisitDate, todayDate);
  const etaWindow = eta ? predictionWindowLabel(eta, ticketVisitDate, todayDate, selectedService, selectedBranch) : "";
  const isTicketScheduledForFuture = Boolean(ticket && ticketVisitDate > todayDate);
  const futureCheckInNotice = `Your visit is scheduled for Tomorrow (${ticketVisitDate}). QR/GPS check-in is available only on the scheduled date.`;
  const existingActiveTicketDate = existingActiveTicket?.scheduledDate
    || existingActiveTicket?.bookingDate
    || existingActiveTicket?.issuedAt?.slice(0, 10);
  const existingActiveTicketDateLabel = existingActiveTicketDate === todayDate
    ? `Today · ${existingActiveTicketDate}`
    : existingActiveTicketDate === tomorrowDate
      ? `Tomorrow · ${existingActiveTicketDate}`
      : existingActiveTicketDate || "date unavailable";

  useEffect(() => {
    if (displayedServices.length > 0 && !displayedServices.some((s) => String(s.id) === String(serviceId))) {
      setServiceId(String(displayedServices[0].id));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [services, tenantId, branchId]);

  useEffect(() => {
    if (visitDate !== todayDate && visitDate !== tomorrowDate) setVisitDate(todayDate);
  }, [todayDate, tomorrowDate, visitDate]);

  async function refreshEta(tok) {
    if (!tok?.id || !ETA_POLLING_STATUSES.has(tok.status)) return;
    try {
      const pred = await predictionApi.calculateEta(tok.id, tok.tenantId || tenantId);
      setEta(pred);
    } catch (requestError) {
      if (isStaleTicketError(requestError)) {
        clearStaleTicket(tok);
      }
      // ETA optional on booking
    }
  }

  function clearStaleTicket(staleTicket) {
    const current = ticketRef.current;
    if (!current?.id || String(current.id) !== String(staleTicket?.id)) return;
    localStorage.removeItem(ticketStorageKey);
    ticketRef.current = null;
    setTicket(null);
    setEta(null);
    setError("");
  }

  function clearReceptionTicket() {
    if (!isReceptionKiosk) return;
    localStorage.removeItem(ticketStorageKey);
    ticketRef.current = null;
    setTicket(null);
    setEta(null);
    setCustomerId("1");
    setCustomerName("");
    setCustomerPhone("");
    setCustomerEmail("");
    setExistingActiveTicket(null);
    setError("");
    setMessage("");
  }

  useEffect(() => {
    if (!ticket?.id || !ETA_POLLING_STATUSES.has(ticket.status)) return undefined;
    const timer = window.setInterval(() => refreshEta(ticket), 10000);
    return () => window.clearInterval(timer);
    // ETA is refreshed on the same cadence as the live queue.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticket?.id, ticket?.tenantId, ticket?.status, tenantId]);

  async function syncPendingOffline() {
    if (!isReceptionKiosk || !navigator.onLine || !tenantId || !branchId) return;
    try {
      const pending = await getOfflineTokens();
      const scoped = pending.filter((item) =>
        String(item.tenantId) === String(tenantId)
        && String(item.branchId) === String(branchId)
      );
      if (scoped.length === 0) return;
      const synced = await v2Api.syncOffline(scoped);
      await removeOfflineTokens(scoped.map((item) => item.clientSyncId));
      setSyncMessage(`${synced.length} offline ticket(s) synchronized.`);
      if (synced.length > 0) {
        notifyToast(`Synced ${synced.length} offline token(s) into the live queue chronologically!`);
      }
      let storedTicket;
      try {
        storedTicket = JSON.parse(localStorage.getItem(ticketStorageKey) || "null");
      } catch {
        storedTicket = null;
      }
      const activeSyncId = ticket?.clientSyncId || storedTicket?.clientSyncId;
      const serverTicket = synced.find((item) => item.clientSyncId === activeSyncId);
      if (serverTicket) {
        setTicket(serverTicket);
        localStorage.setItem(ticketStorageKey, JSON.stringify(serverTicket));
      }
    } catch (err) {
      setSyncMessage(`Offline sync failed: ${getErrorMessage(err)}`);
    }
  }

  async function handleBook(e) {
    e.preventDefault();
    if (!validateForm(e, setError)) return;
    setError(""); setMessage(""); setEta(null);
    setExistingActiveTicket(null);
    const chosenService = displayedServices.find((s) => String(s.id) === String(serviceId));
    if (!chosenService) {
      setError("Please create at least one service under /services first.");
      return;
    }
    setLoading(true);
    try {
      if (!navigator.onLine && isReceptionKiosk) {
        const pin = String(Math.floor(Math.random() * 10000)).padStart(4, "0");
        const queued = await queueOfflineToken({
          tenantId: Number(tenantId),
          branchId: Number(branchId),
          serviceId: Number(chosenService.id),
          customerId: Number(customerId),
          serviceCode: chosenService.serviceCode,
          source: "WALK_IN",
          orgCode,
          recoveryPin: pin,
        });
        const offlineTicket = {
          ...queued,
          id: null,
          tokenNumber: formatOfflineWalkInTokenNumber(queued.localTokenNo),
          status: "READY",
          recoveryPin: pin,
          source: "OFFLINE_SYNC",
          priorityTier: "REGULAR",
          serviceName: chosenService.serviceName,
          visitorName: customerName.trim() || "Walk-in visitor",
          phoneNumber: customerPhone.trim(),
          organizationName: currentTenant?.name || orgCode || "QueueWise Pro",
          issuedAt: new Date().toISOString(),
        };
        setTicket(offlineTicket);
        localStorage.setItem(ticketStorageKey, JSON.stringify(offlineTicket));
        setMessage(`Offline Mode: Issued temporary slip ${queued.localTokenNo} to local storage. Will sync automatically when online.`);
        return;
      }
      if (!navigator.onLine) {
        setError("Online booking is unavailable while offline. Use the reception kiosk to issue an offline token.");
        return;
      }
      const bookingPayload = {
        tenantId: Number(tenantId),
        branchId: Number(branchId) || 1,
        serviceId: Number(chosenService.id),
        serviceCode: chosenService.serviceCode?.trim() || "",
        source,
        priorityTier: specialAssistance ? assistanceTier : "REGULAR",
        bookingDate: source === "ONLINE" ? visitDate : undefined,
        email: customerEmail.trim() || undefined,
      };
      let registeredCustomer;
      if (orgCode && (source === "ONLINE" || isReceptionKiosk)) {
        registeredCustomer = await tokenApi.registerPublicCustomer(orgCode, {
          fullName: customerName.trim(),
          phone: customerPhone.trim(),
          email: customerEmail.trim(),
        });
        bookingPayload.customerId = Number(registeredCustomer.id);
      } else {
        bookingPayload.customerId = Number(customerId);
      }
      const newToken = source === "ONLINE" && orgCode
        ? await tokenApi.bookOnline(orgCode, bookingPayload)
        : await tokenApi.book(bookingPayload);
      let savedToken = newToken;
      const scheduledDate = newToken.bookingDate || newToken.issuedAt?.slice(0, 10) || visitDate;
      if (arrivalQr && newToken.status === "BOOKED" && scheduledDate <= todayDate) {
        savedToken = await tokenApi.arrive(newToken.id, Number(tenantId), { qrToken: arrivalQr });
      }
      const ticketForView = {
        ...savedToken,
        tokenId: savedToken.id,
        tokenNo: savedToken.tokenNumber,
        bookingDate: savedToken.bookingDate || savedToken.issuedAt?.slice(0, 10) || visitDate,
        orgCode,
        serviceName: chosenService.serviceName,
        visitorName: customerName.trim() || (isReceptionKiosk ? "Walk-in visitor" : "Visitor"),
        phoneNumber: customerPhone.trim(),
        email: customerEmail.trim(),
        organizationName: currentTenant?.name || orgCode || "QueueWise Pro",
        branchName: selectedBranch?.name || "",
        bookedAt: new Date().toISOString(),
      };
      setTicket(ticketForView);
      ticketRef.current = ticketForView;
      localStorage.setItem(ticketStorageKey, JSON.stringify(ticketForView));
      if (source === "ONLINE" && registeredCustomer
          && String(registeredCustomer.id) === String(savedToken.customerId)) {
        saveCustomerProfile(orgCode, {
          customerId: registeredCustomer.id,
          tenantId: Number(tenantId),
          fullName: customerName.trim(),
          phone: customerPhone.trim(),
          email: customerEmail.trim(),
          proofTokenId: savedToken.id,
          proofRecoveryPin: savedToken.recoveryPin,
        });
      }
      setMessage(savedToken.status === "READY"
        ? `Token ${savedToken.tokenNumber} booked! Your 4-digit Recovery PIN is ${savedToken.recoveryPin}. Arrival verified via Lobby QR; you are now in the active READY queue.`
        : `Token ${savedToken.tokenNumber} booked! Your 4-digit Recovery PIN is ${savedToken.recoveryPin}. Scan the Lobby QR upon arrival to activate.`);
      if (!isReceptionKiosk && orgCode) {
        navigate(`/org/${encodeURIComponent(orgCode)}/console/${savedToken.id}`);
      } else {
        await refreshEta(savedToken);
      }
    } catch (err) {
      const conflict = err?.response?.data;
      if (conflict?.tokenId && (conflict.tokenNo || conflict.tokenNumber)) {
        const storedTicket = ticket && String(ticket.id) === String(conflict.tokenId) ? ticket : {};
        const activeTicket = {
          ...storedTicket,
          id: conflict.tokenId,
          tokenNumber: conflict.tokenNo || conflict.tokenNumber,
          tenantId: conflict.tenantId || tenantId,
          branchId: conflict.branchId || branchId,
          serviceId: conflict.serviceId || serviceId,
          status: conflict.tokenStatus || "BOOKED",
          scheduledDate: conflict.scheduledDate,
          orgCode,
          serviceName: selectedService?.serviceName,
          organizationName: currentTenant?.name || orgCode || "QueueWise Pro",
          source: "ONLINE",
          recoveryPin: storedTicket.recoveryPin,
        };
        localStorage.setItem(ticketStorageKey, JSON.stringify(activeTicket));
        setExistingActiveTicket(activeTicket);
      } else {
        setError(getErrorMessage(err));
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleCheckIn() {
    if (!ticket?.id) return;
    if (isTicketScheduledForFuture) {
      setError(futureCheckInNotice);
      return;
    }
    setError(""); setMessage("");
    try {
      const updated = await tokenApi.arrive(ticket.id, ticket.tenantId || tenantId, { qrToken: arrivalQr });
      setTicket(updated);
      localStorage.setItem(ticketStorageKey, JSON.stringify(updated));
      setMessage(updated.status === "READY"
        ? "Arrival verified via Lobby QR! You are now in the active READY queue."
        : "Arrival verified. Complete the required document checklist before joining the READY queue.");
      await refreshEta(updated);
    } catch (err) {
      if (isStaleTicketError(err)) {
        clearStaleTicket(ticket);
      } else {
        setError(getErrorMessage(err));
      }
    }
  }

  async function fillBranchQr() {
    setError("");
    try {
      const currentQr = await tenantBranchApi.getBranchQr(branchId);
      setArrivalQr(currentQr.qrToken);
      setMessage("Current lobby QR filled. Verify to activate your booking.");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  async function copyRecoveryPin() {
    try {
      await navigator.clipboard.writeText(ticket.recoveryPin);
      setMessage("Recovery PIN copied to clipboard.");
    } catch {
      setError("Clipboard access is unavailable. Select and copy the PIN manually.");
    }
  }

  async function handleGpsCheckIn() {
    if (isTicketScheduledForFuture) {
      setError(futureCheckInNotice);
      return;
    }
    if (!ticket?.id || !navigator.geolocation) {
      setError("Location access is not available in this browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      setError(""); setMessage("");
      try {
        const updated = await tokenApi.arrive(ticket.id, ticket.tenantId || tenantId, {
          latitude: coords.latitude,
          longitude: coords.longitude,
        });
        setTicket(updated);
        localStorage.setItem(ticketStorageKey, JSON.stringify(updated));
        setMessage(updated.status === "READY"
          ? "Arrival verified via GPS! You are now in the active READY queue."
          : "Location verified. Complete required document checks before joining the READY queue.");
      } catch (err) {
        if (isStaleTicketError(err)) {
          clearStaleTicket(ticket);
        } else {
          setError(getErrorMessage(err));
        }
      }
    }, (err) => setError(`Unable to verify your location: ${err.message}`), {
      enableHighAccuracy: true,
      timeout: 10000,
    });
  }

  return (
    <>
    <div className="container">
      <div className="page-header no-print">
        <div>
          <span className="badge badge-green">{isReceptionKiosk ? "RECEPTION KIOSK" : "VISITOR BOOKING"}</span>
          <h1 className="page-title">{isReceptionKiosk ? "Issue Walk-In Token" : "Book Digital Token"}</h1>
          <p className="page-subtitle">
            {orgCode ? `Booking for ${orgCode} — ` : ""}{isReceptionKiosk ? "Issue a walk-in ticket, even during a network outage." : "Join the virtual queue and track live wait time."}
          </p>
        </div>
      </div>

      <div className={`alert ${isOnline ? "alert-success" : "alert-error"} no-print`}>
        {isOnline ? "Online — bookings are synchronized with the queue." : "Offline — reception kiosk tickets will be saved locally until reconnection."}
      </div>
      {syncMessage && <div className={syncMessage.startsWith("Offline sync failed") ? "alert alert-error no-print" : "alert alert-info no-print"}>{syncMessage}</div>}
      {!isReceptionKiosk && (
        <div className="alert alert-info no-print" role="status">
          Live queue: {liveQueue.ready} ready · {liveQueue.called} called · {liveQueue.inService} in service
          {queueConnected ? " · Live updates connected" : " · Refreshing every 2.5 seconds"}
        </div>
      )}
      {error && <div className="alert alert-error no-print">{error}</div>}
      {message && <div className="alert alert-success no-print">{message}</div>}
      {orgCode && <EmergencyAnnouncementBanner orgCode={orgCode} />}
      {existingActiveTicket && (
        <div className="alert alert-info no-print" role="status">
          <span>
            You already have active token <strong>{existingActiveTicket.tokenNumber}</strong>
            {existingActiveTicket.status ? ` (${existingActiveTicket.status})` : ""}, scheduled for {existingActiveTicketDateLabel}.
          </span>
          <Link className="btn btn-primary btn-sm" to={`/org/${encodeURIComponent(orgCode)}/ticket`}>
            Open My Ticket / Customer Console
          </Link>
        </div>
      )}

      <div className="grid-2 booking-layout">
        <div className="card no-print">
          <div className="card-header">
            <h2 className="card-title"><Ticket size={18} /> Booking Details</h2>
          </div>

          <form noValidate onSubmit={handleBook}>
            {isReceptionKiosk && (
              <>
                <div className="form-group">
                  <label>Organization</label>
                  {tenants.length > 0 ? (
                    <select className="form-control" value={tenantId} onChange={(e) => setTenantId(Number(e.target.value))}>
                      {tenants.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.orgCode})</option>)}
                    </select>
                  ) : <input className="form-control" type="number" min="1" value={tenantId} onChange={(e) => setTenantId(Number(e.target.value))} required />}
                </div>
                <div className="form-group">
                  <label>Branch</label>
                  {branches.length > 0 ? (
                    <select className="form-control" value={branchId} onChange={(e) => setBranchId(e.target.value)} required>
                      {branches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.code})</option>)}
                    </select>
                  ) : <input className="form-control" type="number" min="1" value={branchId} onChange={(e) => setBranchId(e.target.value)} required />}
                </div>
              </>
            )}

            {!isReceptionKiosk && (
              <fieldset className="visit-date-picker">
                <legend>Visit Date</legend>
                <div className="visit-date-options">
                  <button
                    type="button"
                    className={`btn ${visitDate === todayDate ? "btn-primary" : "btn-outline"}`}
                    aria-pressed={visitDate === todayDate}
                    onClick={() => setVisitDate(todayDate)}
                  >
                    Today ({todayDate})
                  </button>
                  <button
                    type="button"
                    className={`btn ${visitDate === tomorrowDate ? "btn-primary" : "btn-outline"}`}
                    aria-pressed={visitDate === tomorrowDate}
                    onClick={() => setVisitDate(tomorrowDate)}
                  >
                    Tomorrow · 1 Day Prior ({tomorrowDate})
                  </button>
                </div>
              </fieldset>
            )}

            <div className="form-group">
              <label>Service</label>
              {displayedServices.length > 0 ? (
                <select className="form-control" value={serviceId} onChange={(e) => setServiceId(e.target.value)} required>
                  {displayedServices.map((s) => (
                    <option key={s.id} value={s.id}>{s.serviceName} · Avg. {s.avgServiceMins} minutes · Remaining {s.remainingCapacity ?? s.availableSlots ?? "—"}</option>
                  ))}
                </select>
              ) : (
                <div className="alert alert-info">{isReceptionKiosk ? <>No services found. <Link to="/admin/services">Add one first</Link>.</> : "No active services are available for this venue yet."}</div>
              )}
            </div>
            {!isReceptionKiosk && selectedService && (
              <div className="booking-hours-summary" role="status">
                <div><strong>Desk Hours:</strong> {selectedService.openAllTime !== false
                  ? "24/7"
                  : `${selectedService.serviceOpenTime?.slice(0, 5) || selectedBranch?.openTime?.slice(0, 5) || "—"}–${selectedService.serviceCloseTime?.slice(0, 5) || selectedBranch?.closeTime?.slice(0, 5) || "—"}`}</div>
                <div><strong>Online Booking Hours:</strong> {selectedService.openAllTime !== false
                  ? "24/7"
                  : `${selectedService.onlineBookingOpenTime?.slice(0, 5) || selectedBranch?.openTime?.slice(0, 5) || "24/7"}–${selectedService.onlineBookingCloseTime?.slice(0, 5) || selectedBranch?.closeTime?.slice(0, 5) || "24/7"}`}</div>
                {visitDate === tomorrowDate && (
                  <div><strong>Tomorrow’s service starts:</strong> {selectedService.serviceOpenTime?.slice(0, 5) || selectedBranch?.openTime?.slice(0, 5) || "09:00"}</div>
                )}
              </div>
            )}

            <div className={isReceptionKiosk || orgCode ? "grid-2" : ""}>
              {orgCode || isReceptionKiosk ? (
                <>
                  {!isReceptionKiosk && (
                    <div
                      className="visitor-details-heading"
                      style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}
                    >
                      <h3 style={{ margin: 0 }}>Visitor Details</h3>
                    </div>
                  )}
                  <div className="form-group">
                    <label htmlFor="customerName">Visitor Name</label>
                    <input id="customerName" className="form-control" value={customerName} onChange={(e) => setCustomerName(e.target.value)} autoComplete="name" minLength="2" maxLength="100" required />
                  </div>
                  <div className="form-group">
                    <label htmlFor="customerPhone">Phone Number</label>
                    <input id="customerPhone" className="form-control" type="tel" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} autoComplete="tel-national" inputMode="numeric" minLength="10" maxLength="10" pattern="[0-9]{10}" title="Enter a 10-digit mobile number." required />
                  </div>
                  <div className="form-group">
                    <label htmlFor="customerEmail">Email Address </label>
                    <input id="customerEmail" className="form-control" type="email" value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} autoComplete="email" maxLength="150" />
                  </div>
                </>
              ) : (
                <div className="form-group">
                  <label>Customer ID</label>
                  <input className="form-control" type="number" min="1" value={customerId} onChange={(e) => setCustomerId(e.target.value)} required />
                </div>
              )}
            </div>

            {(orgCode || isReceptionKiosk) && (
              <fieldset className="assistance-fieldset">
                <legend>Special Assistance (Optional)</legend>
                <label className="checkbox-row assistance-toggle">
                  <input type="checkbox" checked={specialAssistance} onChange={(event) => setSpecialAssistance(event.target.checked)} />
                  <span>Need Priority Assistance?</span>
                </label>
                <p className="muted-text assistance-hint">For a senior citizen (60+), pregnancy, or disability.</p>
                {specialAssistance && (
                  <div className="form-group">
                    <label htmlFor="assistanceTier">Choose the assistance that applies</label>
                    <select id="assistanceTier" className="form-control" value={assistanceTier} onChange={(event) => setAssistanceTier(event.target.value)} required>
                      <option value="SENIOR_CITIZEN">Senior Citizen (60+)</option>
                      <option value="PREGNANT">Pregnant</option>
                      <option value="DISABLED">Differently-Abled</option>
                    </select>
                  </div>
                )}
              </fieldset>
            )}

            <button type="submit" className="btn btn-primary btn-full btn-lg" disabled={loading || displayedServices.length === 0}>
              <Ticket size={17} /> {loading ? "Generating Token..." : "Generate Digital Token"}
            </button>
          </form>
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Your Digital Ticket</h2>
          </div>

          {!ticket ? (
            <div className="empty-state">
              <div className="empty-state-icon"><Ticket size={46} /></div>
              <h3 style={{ margin: "0 0 6px", color: "#334155" }}>No Token Generated</h3>
              <p className="muted-text" style={{ margin: 0 }}>Fill the form and submit to receive your token number and recovery PIN.</p>
            </div>
          ) : (
            <div>
              <div className="boarding-pass">
                <div className="boarding-pass-main">
                  <div className="boarding-pass-heading">
                    <span className="boarding-pass-kicker">QUEUEWISE · DIGITAL PASS</span>
                    <StatusBadge status={ticket.status} />
                  </div>
                  <p className="boarding-pass-title">{ticket.id ? "Token Booked!" : "Offline Ticket Saved"}</p>
                  <span className="boarding-pass-label">YOUR TOKEN</span>
                  <div className="boarding-pass-number">{ticket.tokenNumber}</div>
                  {!isReceptionKiosk && (
                    <div className="boarding-pass-visit-date">
                      <span>Scheduled Visit Date</span>
                      <strong>{ticketVisitDateLabel}</strong>
                    </div>
                  )}
                  <div className="boarding-pass-pin">
                    <span><small>4-Digit Recovery PIN</small><strong>{ticket.recoveryPin}</strong></span>
                    <button type="button" className="btn btn-outline btn-sm" onClick={copyRecoveryPin} disabled={!ticket.recoveryPin}>
                      <Copy size={14} /> Copy
                    </button>
                  </div>
                  {eta && (
                    <div className="boarding-pass-eta" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 12px" }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <Clock size={15} /> Estimated window: <strong>{etaWindow || "Calculating"}</strong>
                      </span>
                      <span aria-hidden="true">•</span>
                      <span>{ticketVisitDateLabel}</span>
                      <span aria-hidden="true">•</span>
                      <small>{eta.confidencePct}% confidence</small>
                    </div>
                  )}
                  <p className="boarding-pass-hint">
                    {ticket.status === "BOOKED" && isTicketScheduledForFuture
                      ? futureCheckInNotice
                      : ticket.status === "BOOKED"
                      ? "Scan the lobby QR or verify GPS on arrival to enter the READY queue."
                      : "Your ticket is saved. Follow the live status and return when your turn is called."}
                  </p>
                </div>
                <div className="boarding-pass-stub">
                  <QRCodeSVG value={`queuewise:${orgCode}:${ticket.id || ticket.clientSyncId || ticket.tokenNumber}`} size={104} bgColor="#ffffff" fgColor="#1e1b4b" />
                  <span>LIVE TICKET</span>
                  <small>{orgCode || "QueueWise Pro"}</small>
                </div>
              </div>

              <div className="detail-row"><span>Token ID</span><strong>{ticket.id ? `#${ticket.id}` : "Pending offline sync"}</strong></div>
              {!isReceptionKiosk && <div className="detail-row"><span>Scheduled Visit Date</span><strong>{ticketVisitDateLabel}</strong></div>}
              <div className="detail-row"><span>Source</span><StatusBadge status={ticket.source} /></div>
              <div className="detail-row"><span>Remaining Daily Capacity</span><strong>{selectedService?.remainingCapacity ?? selectedService?.availableSlots ?? "Updating"}</strong></div>
              {isReceptionKiosk && <div className="detail-row"><span>Priority</span><StatusBadge status={ticket.priorityTier} /></div>}

              {eta && (
                <div className="alert alert-info" style={{ flexDirection: "column", alignItems: "flex-start", gap: 4, marginTop: 16 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700 }}>
                    <Clock size={16} /> Estimated Wait: {eta.predictedWaitMinutes} minutes
                  </div>
                  <div style={{ fontSize: 12.5 }}>
                    Scheduled visit: {ticketVisitDateLabel} · Expected window: {etaWindow || "Calculating"} • Confidence: {eta.confidencePct}%
                  </div>
                </div>
              )}

              <div className="btn-row no-print" style={{ marginTop: 18 }}>
                {isReceptionKiosk ? (
                  <>
                    <button type="button" className="btn btn-dark" onClick={() => window.print()}>
                      <Printer size={15} /> Print Ticket
                    </button>
                  <button type="button" className="btn btn-outline" onClick={clearReceptionTicket}>
                    Clear / Issue Next Walk-In
                  </button>
                  </>
                ) : (
                  <Link
                    to={`/org/${encodeURIComponent(orgCode)}/ticket`}
                    className="btn btn-primary btn-full"
                  >
                    Open My Ticket / Customer Console
                  </Link>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
    {ticket && createPortal(
      <section id="printable-token-slip" aria-label="Printable token receipt">
        <div className="print-slip-organization">{ticket.organizationName || currentTenant?.name || orgCode || "QueueWise Pro"}</div>
        <div className="print-slip-section">
          <span className="print-slip-label">Branch</span>
          <strong>{ticket.branchName || selectedBranch?.name || "Branch"}</strong>
        </div>
        <div className="print-slip-section">
          <span className="print-slip-label">Token No</span>
          <strong className="print-slip-token">{ticket.tokenNumber}</strong>
        </div>
        <div className="print-slip-section">
          <span className="print-slip-label">Service</span>
          <strong>{ticket.serviceName || selectedService?.serviceName || "Queue service"}</strong>
        </div>
        <div className="print-slip-section">
          <span className="print-slip-label">Scheduled Visit Date</span>
          <strong>{ticketVisitDateLabel}</strong>
        </div>
        <div className="print-slip-section">
          <span className="print-slip-label">Estimated Wait / Window</span>
          <strong>{eta
            ? `${eta.predictedWaitMinutes} minutes · ${etaWindow || "Calculating"}`
            : "Check live customer console for ETA"}</strong>
        </div>
        <div className="print-slip-section">
          <span className="print-slip-label">Visitor Name</span>
          <strong>{ticket.visitorName || customerName.trim() || "Visitor"}</strong>
        </div>
        <div className="print-slip-section">
          <span className="print-slip-label">Phone Number</span>
          <strong>{ticket.phoneNumber || customerPhone.trim() || "Not provided"}</strong>
        </div>
        <div className="print-slip-section">
          <span className="print-slip-label">Issued Time</span>
          <strong>{ticket.bookedAt
            ? new Date(ticket.bookedAt).toLocaleString()
            : ticket.issuedAt ? new Date(ticket.issuedAt).toLocaleString() : new Date().toLocaleString()}</strong>
        </div>
        <div className="print-slip-section">
          <span className="print-slip-label">Recovery PIN</span>
          <strong>{ticket.recoveryPin || "Unavailable"}</strong>
        </div>
      </section>,
      document.body
    )}
    </>
  );
}
