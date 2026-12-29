import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { BellRing, CheckCircle2, ClipboardCheck, Clock, Copy, MapPin, Printer, QrCode, RotateCcw, Search, Ticket, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { tokenApi } from "../api/tokenApi.js";
import { predictionApi } from "../api/predictionApi.js";
import { feedbackApi } from "../../dev4-analytics-feedback/api/feedbackApi.js";
import { serviceApi } from "../../dev2-services-counters/api/serviceApi.js";
import { tenantBranchApi } from "../../dev1-auth-admin/api/tenantBranchApi.js";
import { getUser } from "../../dev1-auth-admin/utils/session.js";
import { getErrorMessage } from "../../../shared/api/httpClient.js";
import useActionStatus from "../../../shared/hooks/useActionStatus.js";
import { useQueueSocket } from "../../../shared/hooks/useQueueSocket.js";
import formatEtaWindow from "../../../shared/utils/formatEtaWindow.js";
import { v2Api } from "../../../shared/api/v2Api.js";
import StatusBadge from "../../../shared/components/StatusBadge.jsx";
import { validateForm } from "../../../shared/utils/formValidation.js";
import { notifyToast } from "../../../shared/utils/toastEvents.js";
import EmergencyAnnouncementBanner from "../../../shared/components/EmergencyAnnouncementBanner.jsx";
import { readCustomerProfile, saveCustomerProfile, isStaffWalkInTicket } from "../utils/customerProfile.js";

const PROGRESS_STEPS = ["BOOKED", "READY", "CALLED", "IN_SERVICE", "COMPLETED"];
const ETA_POLLING_STATUSES = new Set([
  "BOOKED", "READY", "HOLD_DOCS", "RECOVERY_QUEUED",
  "CALLED", "SERVING", "IN_SERVICE",
]);

function isStaleTicketError(error) {
  return [404, 410].includes(error?.response?.status);
}

function getQrPayload(value) {
  try {
    return new URL(value, window.location.origin).searchParams.get("qr") || value;
  } catch {
    return value;
  }
}

function customerTicketKey(orgCode, user, ticket) {
  return `qw_customer_ticket_${String(orgCode || user?.orgCode || ticket?.orgCode || ticket?.tenantId || "visitor").toUpperCase()}`;
}

function isStaleConsoleTicket(ticket) {
  if (!ticket) return false;
  if (ticket.status === "CANCELLED") return true;
  if (ticket.status === "COMPLETED") return false;
  const visitDate = ticket.scheduledDate || ticket.bookingDate || ticket.issuedAt?.slice(0, 10);
  return Boolean(visitDate && visitDate < formatLocalDateValue(new Date()));
}

function readStoredTicket(orgCode, user, consoleMode = false) {
  const key = consoleMode
    ? `qw_customer_ticket_${orgCode?.toUpperCase() || user?.orgCode?.toUpperCase() || user?.tenantId || "visitor"}`
    : `qw_active_ticket_${orgCode?.toUpperCase() || user?.tenantId || "visitor"}`;
  try {
    const ticket = JSON.parse(localStorage.getItem(key) || "null");
    if (ticket?.orgCode && orgCode && ticket.orgCode.toUpperCase() !== orgCode.toUpperCase()) return null;
    if (!ticket) return null;
    if (consoleMode && (isStaffWalkInTicket(ticket) || isStaleConsoleTicket(ticket))) return null;
    return {
      ...ticket,
      id: ticket.id ?? ticket.tokenId,
      tokenId: ticket.tokenId ?? ticket.id,
      tokenNumber: ticket.tokenNumber ?? ticket.tokenNo,
      tokenNo: ticket.tokenNo ?? ticket.tokenNumber,
    };
  } catch {
    return null;
  }
}

function formatLocalTime(value) {
  const [hours, minutes] = String(value || "").split(":");
  if (hours == null || minutes == null) return value;
  const date = new Date();
  date.setHours(Number(hours), Number(minutes), 0, 0);
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function formatLocalDateValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function clockAtOffset(anchorValue, offsetMinutes) {
  const date = new Date(anchorValue);
  if (Number.isNaN(date.getTime())) return "";
  date.setMinutes(date.getMinutes() + Number(offsetMinutes || 0));
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}:00`;
}

function sameRecord(left, right) {
  if (Object.is(left, right)) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return false;
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  return leftKeys.length === rightKeys.length
    && leftKeys.every((key) => Object.is(left[key], right[key]));
}

function sameRecordList(left, right) {
  return left.length === right.length
    && left.every((record, index) => sameRecord(record, right[index]));
}

function getCustomerStatusMessage(status, position, counterLabel) {
  const counterName = counterLabel && /^counter\b/i.test(String(counterLabel))
    ? counterLabel
    : `Counter ${counterLabel || "assigned counter"}`;
  switch (status) {
    case "BOOKED":
      return "Booked — Scan the 5-min Lobby QR upon arrival to join the active queue.";
    case "HOLD_DOCS":
      return "Action Required — Check off your required documents above to clear for counter call.";
    case "READY":
      return `In Active Queue (Position #${position}) — Ready for counter dispatch.`;
    case "CALLED":
      return `YOUR TURN NOW — Proceed immediately to ${counterName}!`;
    case "SERVING":
    case "IN_SERVICE":
      return `Currently Being Served at ${counterName}.`;
    case "CANCELLED":
      return "Ticket Cancelled — Enter your Recovery PIN below to rejoin the queue.";
    case "COMPLETED":
      return "Your visit is complete. This token is saved in My Visit History.";
    default:
      return "Your ticket is being updated. Follow the live status and alerts below.";
  }
}

export default function RecoverTicketPage({ consoleMode: consoleModeProp = false, initialTab, mode }) {
  const user = getUser();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const searchParamsKey = searchParams.toString();
  const { orgCode: routeOrgCode, tokenId: routeTokenId } = useParams();
  const consoleMode = mode === "CONSOLE" || consoleModeProp || initialTab === "console";
  const recoveryMode = mode === "RECOVER" || initialTab === "recover";
  const initialOrgCode = recoveryMode
    ? routeOrgCode || ""
    : routeOrgCode || searchParams.get("org") || user?.orgCode
      || localStorage.getItem("qw_last_org_code")
      || localStorage.getItem("qw_active_org_code") || "";
  const [orgCode, setOrgCode] = useState(initialOrgCode);
  const [tokenNumber, setTokenNumber] = useState("");
  const [recoveryPin, setRecoveryPin] = useState("");
  const [restorePin, setRestorePin] = useState("");
  const [ticket, setTicket] = useState(() => {
    if (recoveryMode) return null;
    const stored = readStoredTicket(initialOrgCode, user, consoleMode);
    return routeTokenId && String(stored?.id) !== routeTokenId ? null : stored;
  });
  const ticketRef = useRef(ticket);
  ticketRef.current = ticket;
  const [serviceInfo, setServiceInfo] = useState(null);
  const [branchInfo, setBranchInfo] = useState(null);
  const [selectedDocuments, setSelectedDocuments] = useState([]);
  const [eta, setEta] = useState(null);
  const [arrivalQr, setArrivalQr] = useState("");
  const [gpsCheckInAvailable, setGpsCheckInAvailable] = useState(false);
  const [travelMinutes, setTravelMinutes] = useState(10);
  const [error, setError] = useState("");
  const [message, setMessage] = useActionStatus();
  const [loading, setLoading] = useState(false);
  const [feedbackRating, setFeedbackRating] = useState(5);
  const [feedbackComment, setFeedbackComment] = useState("");
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false);
  const [recoveryFormOpen, setRecoveryFormOpen] = useState(false);
  const [turnAlert, setTurnAlert] = useState(null);
  const [queueStatusEvents, setQueueStatusEvents] = useState([]);
  const [turnAlertDismissed, setTurnAlertDismissed] = useState(false);
  const [customerProfile, setCustomerProfile] = useState(() => readCustomerProfile(initialOrgCode));
  const [profileEmailDraft, setProfileEmailDraft] = useState("");
  const [profileEmailSaving, setProfileEmailSaving] = useState(false);
  const [visitHistory, setVisitHistory] = useState([]);
  const [visitHistoryError, setVisitHistoryError] = useState("");
  const [visitHistoryLoading, setVisitHistoryLoading] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState(() =>
    "Notification" in window ? window.Notification.permission : "unsupported"
  );
  const handledNotificationIds = useRef(new Set());
  const noDocsAutoSubmit = useRef(new Set());
  const qrVideoRef = useRef(null);
  const qrScannerRef = useRef({ stream: null, timer: null });
  const pinnedRefreshInFlight = useRef(false);
  const announcedTransitions = useRef(new Set());
  const [isScanningQr, setIsScanningQr] = useState(false);
  const { data: liveQueue, connected: queueConnected, lastEventAt } = useQueueSocket(
    ticket?.branchId || user?.branchId || 0,
    ticket?.tenantId || user?.tenantId || 0,
    2500,
    ticket?.id
  );
  const liveTicketUpdate = liveQueue.tokens?.find((item) =>
    String(item.id ?? item.tokenId) === String(ticket?.tokenId ?? ticket?.id)
  );
  useEffect(() => {
    const contextualOrgCode = routeOrgCode
      || (!recoveryMode ? new URLSearchParams(searchParamsKey).get("org") : null);
    if (contextualOrgCode) setOrgCode(contextualOrgCode);
  }, [routeOrgCode, searchParamsKey, recoveryMode]);

  useEffect(() => {
    if (orgCode.trim()) localStorage.setItem("qw_last_org_code", orgCode.trim().toUpperCase());
  }, [orgCode]);

  useEffect(() => {
    if (!consoleMode || !orgCode) return;
    const key = customerTicketKey(orgCode, user, null);
    try {
      const stored = JSON.parse(localStorage.getItem(key) || "null");
      if (stored && (isStaffWalkInTicket(stored) || isStaleConsoleTicket(stored))) {
        localStorage.removeItem(key);
      }
    } catch {
      localStorage.removeItem(key);
    }
  }, [consoleMode, orgCode, user?.orgCode, user?.tenantId]);

  useEffect(() => {
    setCustomerProfile(readCustomerProfile(orgCode));
  }, [orgCode]);

  useEffect(() => {
    setProfileEmailDraft(customerProfile?.email || "");
  }, [customerProfile?.customerId, customerProfile?.email]);

  useEffect(() => {
    setSelectedDocuments([]);
    setTurnAlert(null);
    setQueueStatusEvents([]);
    handledNotificationIds.current.clear();
  }, [ticket?.id, ticket?.serviceId]);

  useEffect(() => {
    setFeedbackRating(5);
    setFeedbackComment("");
  }, [ticket?.id]);

  useEffect(() => () => {
    const scanner = qrScannerRef.current;
    if (scanner.timer) window.clearTimeout(scanner.timer);
    if (scanner.stream) scanner.stream.getTracks().forEach((track) => track.stop());
  }, []);

  useEffect(() => {
    const previous = ticketRef.current;
    const updated = liveTicketUpdate;
    if (!previous?.id || !updated
        || String(updated.id ?? updated.tokenId) !== String(previous.tokenId ?? previous.id)) return;
    if (consoleMode && (isStaffWalkInTicket(previous) || isStaffWalkInTicket(updated))) {
      clearCustomerConsoleTicket(previous);
      return;
    }
    if (consoleMode && updated.status === "CANCELLED") {
      clearCustomerConsoleTicket(previous);
      return;
    }

    const changedFields = [
      "status",
      "counterId",
      "counterLabel",
      "position",
      "isRoamLocked",
      "roamUntil",
      "arrivedAt",
      "calledAt",
      "completedAt",
      "estimatedWaitMins",
      "expectedStart",
      "expectedEnd",
    ];
    const hasChanged = changedFields.some((field) =>
      updated[field] !== undefined && !Object.is(updated[field], previous[field])
    );
    if (!hasChanged) return;

    const current = {
      ...previous,
      ...Object.fromEntries(Object.entries(updated).filter(([, value]) => value !== undefined)),
      orgCode: previous.orgCode || orgCode,
    };
    current.tokenId = current.id;
    current.tokenNo = current.tokenNumber;
    if (current.status && current.status !== previous.status) {
      recordStatusChange(previous, current);
    }
    ticketRef.current = current;
    setTicket(current);
    localStorage.setItem(
      customerTicketKey(orgCode, user, current),
      JSON.stringify(current)
    );
  }, [
    liveTicketUpdate?.id,
    liveTicketUpdate?.status,
    liveTicketUpdate?.counterId,
    liveTicketUpdate?.counterLabel,
    liveTicketUpdate?.position,
    liveTicketUpdate?.isRoamLocked,
    liveTicketUpdate?.roamUntil,
    liveTicketUpdate?.arrivedAt,
    liveTicketUpdate?.calledAt,
    liveTicketUpdate?.completedAt,
    liveTicketUpdate?.estimatedWaitMins,
    liveTicketUpdate?.expectedStart,
    liveTicketUpdate?.expectedEnd,
    ticket?.id,
    ticket?.tokenId,
    ticket?.status,
    ticket?.counterId,
    ticket?.counterLabel,
    ticket?.position,
    ticket?.isRoamLocked,
    ticket?.roamUntil,
    ticket?.arrivedAt,
    ticket?.calledAt,
    ticket?.completedAt,
    ticket?.estimatedWaitMins,
    ticket?.expectedStart,
    ticket?.expectedEnd,
    orgCode,
    user?.orgCode,
    consoleMode,
  ]);

  useEffect(() => {
    if (ticket?.status === "CANCELLED" && ticket.recoveryPin) {
      setRestorePin(ticket.recoveryPin);
    }
  }, [ticket?.status, ticket?.recoveryPin]);

  const latestNotification = (liveQueue.notifications || []).find((notification) =>
      String(notification.tokenId) === String(ticket?.id)
      && !handledNotificationIds.current.has(notification.id)
    );
  useEffect(() => {
    if (!latestNotification) return;
    handledNotificationIds.current.add(latestNotification.id);
    setTurnAlert(latestNotification);
  }, [latestNotification?.id, ticket?.id]);

  useEffect(() => {
    if (recoveryMode) {
      ticketRef.current = null;
      setTicket(null);
      setTokenNumber("");
      setRecoveryPin("");
      return;
    }
    const stored = readStoredTicket(orgCode, user, consoleMode);
    const matchesRoute = !routeTokenId
      || String(stored?.tokenId ?? stored?.id) === String(routeTokenId);
    const pinnedTicket = matchesRoute ? stored : null;
    setTicket(pinnedTicket);
    setTokenNumber(pinnedTicket?.tokenNumber || "");
    setRecoveryPin(pinnedTicket?.recoveryPin || "");
  }, [orgCode, user?.tenantId, consoleMode, routeTokenId, recoveryMode]);

  useEffect(() => {
    if (!consoleMode || !ticket?.customerId || !customerProfile?.customerId) return;
    if (String(ticket.customerId) !== String(customerProfile.customerId)) {
      setTicket(null);
      setVisitHistory([]);
      setVisitHistoryError("This saved ticket does not match the verified customer profile on this device. Recover your own ticket with its PIN.");
    }
  }, [consoleMode, ticket?.customerId, customerProfile?.customerId]);

  function activeTicketStorageKey(current = ticketRef.current) {
    return consoleMode
      ? customerTicketKey(orgCode, user, current)
      : `qw_active_ticket_${String(orgCode || user?.orgCode || current?.orgCode || current?.tenantId || "visitor").toUpperCase()}`;
  }

  function clearStaleTicket(staleTicket) {
    const current = ticketRef.current;
    if (!current?.id || String(current.id) !== String(staleTicket?.id)) return;
    localStorage.removeItem(activeTicketStorageKey(current));
    ticketRef.current = null;
    setTicket(null);
    setEta(null);
    setError("");
  }

  function clearCustomerConsoleTicket(current = ticketRef.current) {
    if (!current?.id) return;
    localStorage.removeItem(customerTicketKey(orgCode, user, current));
    ticketRef.current = null;
    setTicket(null);
    setEta(null);
  }

  useEffect(() => {
    let active = true;
    async function refreshPinnedTicket() {
      const pinnedTicket = ticketRef.current;
      if (!pinnedTicket?.id || !pinnedTicket?.tenantId || pinnedRefreshInFlight.current) return;
      pinnedRefreshInFlight.current = true;
      try {
        const shouldPollEta = ETA_POLLING_STATUSES.has(pinnedTicket.status);
        const [updated, predictionResult] = await Promise.allSettled([
          tokenApi.getToken(pinnedTicket.id, pinnedTicket.tenantId),
          shouldPollEta
            ? predictionApi.calculateEta(pinnedTicket.id, pinnedTicket.tenantId)
            : Promise.resolve(null),
        ]);
        if (!active) return;
        if (updated.status === "rejected") {
          if (isStaleTicketError(updated.reason)) {
            clearStaleTicket(pinnedTicket);
            return;
          }
          setError(getErrorMessage(updated.reason));
          return;
        }
        if (predictionResult.status === "rejected" && isStaleTicketError(predictionResult.reason)) {
          clearStaleTicket(pinnedTicket);
          return;
        }

        const current = ticketRef.current;
        if (!current || String(current.id) !== String(pinnedTicket.id)) return;
        if (consoleMode && (isStaffWalkInTicket(updated.value) || updated.value.status === "CANCELLED")) {
          clearCustomerConsoleTicket(current);
          return;
        }
        const next = {
          ...current,
          ...updated.value,
          counterLabel: updated.value.counterLabel || current.counterLabel,
          orgCode: current.orgCode || orgCode,
        };
        if (predictionResult.status === "fulfilled" && predictionResult.value) {
          const prediction = predictionResult.value;
          setEta((previous) =>
            sameRecord(previous, prediction) ? previous : prediction
          );
          next.estimatedWaitMins = prediction.predictedWaitMinutes ?? current.estimatedWaitMins;
          if (prediction.calculatedAt != null) {
            next.expectedStart = clockAtOffset(prediction.calculatedAt, prediction.windowStartMinutes);
            next.expectedEnd = clockAtOffset(prediction.calculatedAt, prediction.windowEndMinutes);
          }
        }
        if (sameRecord(current, next)) return;
        if (next.status !== current.status) recordStatusChange(current, next);
        ticketRef.current = next;
        setTicket(next);
        const storageKey = consoleMode
          ? customerTicketKey(orgCode, user, next)
          : `qw_active_ticket_${String(orgCode || user?.orgCode || next.orgCode || next.tenantId || "visitor").toUpperCase()}`;
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch (requestError) {
        if (active) setError(getErrorMessage(requestError));
      } finally {
        pinnedRefreshInFlight.current = false;
      }
    }
    refreshPinnedTicket();
    const timer = window.setInterval(refreshPinnedTicket, 3000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [ticket?.id, ticket?.tenantId, lastEventAt, orgCode, consoleMode, user?.orgCode]);

  useEffect(() => {
    let active = true;
    async function loadVisitHistory() {
      const profileMatchesTicket = customerProfile?.customerId
        && String(customerProfile.customerId) === String(ticket?.customerId);
      const proofTokenId = profileMatchesTicket ? ticket.id : customerProfile?.proofTokenId;
      const proofPin = profileMatchesTicket ? ticket.recoveryPin : customerProfile?.proofRecoveryPin;
      const historyTenantId = ticket?.tenantId || customerProfile?.tenantId;
      if (!consoleMode || !historyTenantId || !customerProfile?.customerId || !customerProfile?.phone
          || !proofTokenId || !proofPin
          || (ticket && !profileMatchesTicket)
          || (ticket && isStaffWalkInTicket(ticket))) {
        setVisitHistory((previous) => previous.length === 0 ? previous : []);
        return;
      }
      setVisitHistoryLoading(true);
      setVisitHistoryError("");
      try {
        const history = await tokenApi.fetchCustomerHistory({
          tenantId: historyTenantId,
          customerId: customerProfile.customerId,
          tokenId: proofTokenId,
          recoveryPin: proofPin,
          phone: customerProfile.phone,
          email: customerProfile.email,
        });
        if (active) {
          const nextHistory = Array.isArray(history) ? history : [];
          setVisitHistory((previous) =>
            sameRecordList(previous, nextHistory) ? previous : nextHistory
          );
        }
      } catch (requestError) {
        if (active) setVisitHistoryError(getErrorMessage(requestError));
      } finally {
        if (active) setVisitHistoryLoading(false);
      }
    }
    loadVisitHistory();
    return () => { active = false; };
  }, [consoleMode, customerProfile?.customerId, customerProfile?.phone, customerProfile?.email, customerProfile?.tenantId, customerProfile?.proofTokenId, customerProfile?.proofRecoveryPin, ticket?.tenantId, ticket?.customerId, ticket?.id, ticket?.recoveryPin, orgCode]);

  useEffect(() => {
    let active = true;
    async function loadService() {
      if (!ticket?.serviceId) return;
      try {
        const services = await serviceApi.fetchAll();
        const service = services.find((item) =>
          String(item.id) === String(ticket.serviceId)
          && String(item.tenantId) === String(ticket.tenantId)
        );
        if (active) setServiceInfo((previous) =>
          sameRecord(previous, service || null) ? previous : service || null
        );
      } catch (requestError) {
        if (active) setError(getErrorMessage(requestError));
      }
    }
    loadService();
    return () => { active = false; };
  }, [ticket?.serviceId, ticket?.tenantId]);

  const requiredDocsValue = serviceInfo?.requiredDocsJson || serviceInfo?.requiredDocs || "";
  const hasServiceInfo = Boolean(serviceInfo);
  useEffect(() => {
    if (!ticket?.id || !hasServiceInfo || !["BOOKED", "HOLD_DOCS"].includes(ticket.status)) return;
    const requiredDocs = documentNames(requiredDocsValue);
    if (requiredDocs.length > 0 || noDocsAutoSubmit.current.has(String(ticket.id))) return;
    noDocsAutoSubmit.current.add(String(ticket.id));
    runTicketAction(
      () => tokenApi.verifyDocs(ticket.id, ticket.tenantId, []),
      (updated) => updated.status === "READY"
        ? "No required documents for this service — checklist verified and ticket is READY."
        : "No required documents were recorded. Verify arrival to join the READY queue."
    );
  // The token/service pair is intentionally submitted once after service metadata loads.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticket?.id, ticket?.tenantId, ticket?.status, hasServiceInfo, requiredDocsValue]);

  useEffect(() => {
    let active = true;
    async function checkGpsAvailability() {
      if (!ticket?.branchId || !ticket?.tenantId) {
        setGpsCheckInAvailable(false);
        return;
      }
      try {
        const branches = await tenantBranchApi.getBranchesByTenant(ticket.tenantId);
        const branch = branches.find((item) => String(item.id) === String(ticket.branchId));
        if (active) {
          setBranchInfo(branch || null);
          setGpsCheckInAvailable(branch?.latitude != null && branch?.longitude != null);
        }
      } catch (requestError) {
        if (active) {
          setBranchInfo(null);
          setGpsCheckInAvailable(false);
          setError(getErrorMessage(requestError));
        }
      }
    }
    checkGpsAvailability();
    return () => { active = false; };
  }, [ticket?.branchId, ticket?.tenantId]);

  function persistTicket(updated) {
    const current = {
      ...ticket,
      ...updated,
      orgCode: updated.orgCode || ticket?.orgCode || orgCode,
    };
    current.id = current.id ?? current.tokenId;
    current.tokenId = current.tokenId ?? current.id;
    current.tokenNumber = current.tokenNumber ?? current.tokenNo;
    current.tokenNo = current.tokenNo ?? current.tokenNumber;
    if (ticket?.id && String(ticket.id) === String(current.id) && ticket.status !== current.status) {
      recordStatusChange(ticket, current);
    }
    if (consoleMode && current.status === "CANCELLED") {
      clearCustomerConsoleTicket(current);
      return;
    }
    ticketRef.current = current;
    setTicket(current);
    const key = consoleMode
      ? customerTicketKey(orgCode, user, current)
      : `qw_active_ticket_${String(orgCode || user?.orgCode || current.orgCode || current.tenantId || "visitor").toUpperCase()}`;
    if (!consoleMode || !isStaffWalkInTicket(current)) {
      localStorage.setItem(key, JSON.stringify(current));
    }
  }

  function recordStatusChange(previous, updated) {
    setQueueStatusEvents((events) => [{
      id: `status-${updated.id}-${Date.now()}-${updated.status}`,
      title: "Live status changed",
      message: `${previous.status} → ${updated.status}`,
      createdAt: new Date().toISOString(),
    }, ...events].slice(0, 10));
    const transitionKey = `${updated.id}:${updated.status}`;
    if (announcedTransitions.current.has(transitionKey)) return;
    announcedTransitions.current.add(transitionKey);
    if (updated.status === "CALLED") {
      const label = updated.counterLabel || (updated.counterId ? `Counter ${updated.counterId}` : "your assigned counter");
      notifyToast(`Your turn! Please proceed to ${label}`, "success");
    } else if (updated.status === "COMPLETED") {
      notifyToast("Your service is complete.", "success");
    }
  }

  async function handleRecover(event) {
    event.preventDefault();
    if (!validateForm(event, setError)) return;
    setError(""); setMessage(""); setLoading(true);
    try {
      const code = orgCode.trim().toUpperCase();
      const tenants = await tenantBranchApi.getTenants();
      const tenant = tenants.find((item) => item.orgCode?.toUpperCase() === code);
      if (!tenant) throw new Error(`No organization found with code "${code}".`);
      const branches = await tenantBranchApi.getBranchesByTenant(tenant.id);
      const branchId = ticket?.tenantId === tenant.id && ticket?.branchId
        ? ticket.branchId
        : branches.find((branch) => branch.isActive !== false)?.id;
      if (!branchId) throw new Error("No active branch is available for this organization.");
      const data = await tokenApi.recover({
        tenantId: tenant.id,
        branchId,
        tokenNumber,
        recoveryPin,
      });
      const recoveredTicket = {
        ...data,
        orgCode: tenant.orgCode,
        id: data.id ?? data.tokenId,
        tokenId: data.tokenId ?? data.id,
        tokenNumber: data.tokenNumber ?? data.tokenNo,
        tokenNo: data.tokenNo ?? data.tokenNumber,
      };
      ticketRef.current = recoveredTicket;
      setTicket(recoveredTicket);
      if (isStaffWalkInTicket(recoveredTicket)) {
        setMessage("Staff walk-in tickets are not stored in the Customer Console.");
        setRecoveryFormOpen(false);
        return;
      }
      localStorage.setItem(
        customerTicketKey(tenant.orgCode, user, recoveredTicket),
        JSON.stringify(recoveredTicket)
      );
      if (!isStaffWalkInTicket(recoveredTicket) && recoveredTicket.customerId) {
        try {
          const profile = await tokenApi.fetchCustomerProfile({
            tenantId: tenant.id,
            customerId: recoveredTicket.customerId,
            tokenId: recoveredTicket.id,
            recoveryPin,
          });
          const savedProfile = saveCustomerProfile(tenant.orgCode, {
            ...profile,
            tenantId: tenant.id,
            proofTokenId: recoveredTicket.id,
            proofRecoveryPin: recoveryPin,
          });
          setCustomerProfile(savedProfile);
        } catch (profileError) {
          notifyToast(`Ticket recovered, but customer profile could not be loaded: ${getErrorMessage(profileError)}`, "warning");
        }
      }
      setMessage(`Ticket ${recoveredTicket.tokenNumber} recovered successfully!`);
      setRecoveryFormOpen(false);
      navigate(`/org/${encodeURIComponent(tenant.orgCode)}/console/${recoveredTicket.id}`);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }

  async function runTicketAction(action, successMessage) {
    if (!ticket?.id) return;
    setError(""); setMessage("");
    try {
      const updated = await action();
      persistTicket(updated);
      setMessage(typeof successMessage === "function" ? successMessage(updated) : successMessage);
    } catch (requestError) {
      if (isStaleTicketError(requestError)) {
        clearStaleTicket(ticketRef.current);
      } else {
        setError(getErrorMessage(requestError));
      }
    }
  }

  function toggleDocument(documentName) {
    const nextDocuments = selectedDocuments.includes(documentName)
      ? selectedDocuments.filter((name) => name !== documentName)
      : [...selectedDocuments, documentName];
    setSelectedDocuments(nextDocuments);
  }

  function documentNames(value) {
    if (!value) return [];
    const trimmed = value.trim();
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed.filter((name) => typeof name === "string").map((name) => name.trim()).filter(Boolean);
      } catch {
        return trimmed.split(",").map((name) => name.trim()).filter(Boolean);
      }
    }
    return trimmed.split(",").map((name) => name.trim()).filter(Boolean);
  }

  function handleVerifyDocuments() {
    if (!ticket?.id) return;
    const requiredDocs = documentNames(serviceInfo?.requiredDocsJson || serviceInfo?.requiredDocs);
    const missingDocs = requiredDocs.filter((name) => !selectedDocuments.includes(name));
    if (missingDocs.length) {
      setError(`Please confirm all required documents: ${missingDocs.join(", ")}.`);
      return;
    }
    if (!window.confirm("Yes, I have all required documents. Confirm and submit this checklist?")) return;
    runTicketAction(
      () => tokenApi.verifyDocs(ticket.id, ticket.tenantId, selectedDocuments),
      (updated) => updated.status === "HOLD_DOCS"
        ? "Missing mandatory documents — Token placed on soft hold (HOLD_DOCS)."
        : updated.status === "READY"
          ? "Mandatory documents verified — Token cleared for counter call!"
          : "Documents recorded. Arrival check-in is still required."
    );
  }

  async function handleFillLobbyQr() {
    if (!ticket?.branchId) return;
    setError("");
    try {
      const currentQr = await tenantBranchApi.getBranchQr(ticket.branchId);
      setArrivalQr(currentQr.qrToken);
      setMessage("Current lobby QR loaded. Verify it to check in.");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  function stopQrScanner() {
    const scanner = qrScannerRef.current;
    if (scanner.timer) window.clearTimeout(scanner.timer);
    if (scanner.stream) scanner.stream.getTracks().forEach((track) => track.stop());
    if (qrVideoRef.current) qrVideoRef.current.srcObject = null;
    qrScannerRef.current = { stream: null, timer: null };
    setIsScanningQr(false);
  }

  async function handleStartQrScan() {
    if (isTomorrowToken) {
      setError(futureCheckInNotice);
      return;
    }
    if (!("BarcodeDetector" in window) || !navigator.mediaDevices?.getUserMedia) {
      setError("Camera QR scanning is not supported in this browser. Paste the scanned QR value or load the current demo QR.");
      return;
    }
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      qrScannerRef.current.stream = stream;
      const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
      if (!qrVideoRef.current) throw new Error("Camera preview is unavailable.");
      qrVideoRef.current.srcObject = stream;
      await qrVideoRef.current.play();
      setIsScanningQr(true);
      const scanFrame = async () => {
        if (qrScannerRef.current.stream !== stream) return;
        try {
          const [result] = await detector.detect(qrVideoRef.current);
          if (result?.rawValue) {
            const scannedValue = getQrPayload(result.rawValue);
            setArrivalQr(scannedValue);
            stopQrScanner();
            runTicketAction(
              () => tokenApi.arrive(ticket.id, ticket.tenantId, { qrToken: scannedValue }),
              (updated) => updated.status === "READY"
                ? "Lobby QR scanned and arrival verified — you are READY."
                : "Lobby QR scanned. Complete the required document checklist to join the queue."
            );
            return;
          }
          qrScannerRef.current.timer = window.setTimeout(scanFrame, 250);
        } catch (scanError) {
          stopQrScanner();
          setError(`Unable to scan the lobby QR: ${getErrorMessage(scanError)}`);
        }
      };
      scanFrame();
    } catch (scanError) {
      stopQrScanner();
      setError(`Unable to start lobby QR scanner: ${getErrorMessage(scanError)}`);
    }
  }

  function handleVerifyLobbyQr() {
    if (isTomorrowToken) {
      setError(futureCheckInNotice);
      return;
    }
    if (!arrivalQr.trim()) {
      handleStartQrScan();
      return;
    }
    runTicketAction(
      () => tokenApi.arrive(ticket.id, ticket.tenantId, { qrToken: getQrPayload(arrivalQr.trim()) }),
      (updated) => updated.status === "READY"
        ? "Arrival verified via Lobby QR! You are now in the active READY queue."
        : "Lobby QR verified. Complete the required document checklist before joining the READY queue."
    );
  }

  function handleCancelTicket() {
    if (!ticket?.id || !window.confirm("Cancel this ticket? Your place in the queue will be released.")) return;
    runTicketAction(
      () => tokenApi.cancel(ticket.id, ticket.tenantId, ticket.recoveryPin || recoveryPin),
      (updated) => `Ticket ${updated.tokenNumber} cancelled. You can book another service if needed.`
    );
  }

  function handleRestoreCancelled(event) {
    event.preventDefault();
    if (!validateForm(event, setError)) return;
    if (!/^[0-9]{4}$/.test(restorePin)) {
      const validationMessage = "Enter the 4-digit Recovery PIN to restore this token.";
      setError(validationMessage);
      notifyToast(validationMessage, "error");
      return;
    }
    runTicketAction(
      () => tokenApi.restore(ticket.id, ticket.tenantId, restorePin),
      (updated) => {
        setRestorePin("");
        return `Token ${updated.tokenNumber} restored${updated.status === "READY" ? " to the queue" : " — verify arrival to join the queue"}.`;
      }
    );
  }

  async function handleCopyPin() {
    try {
      await navigator.clipboard.writeText(ticket.recoveryPin || recoveryPin);
      setMessage("Recovery PIN copied to clipboard.");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  async function handleSaveProfileEmail(event) {
    event.preventDefault();
    const proofTokenId = ticket?.customerId
      && String(ticket.customerId) === String(customerProfile?.customerId)
      ? ticket.id
      : customerProfile?.proofTokenId;
    const proofPin = ticket?.customerId
      && String(ticket.customerId) === String(customerProfile?.customerId)
      ? ticket.recoveryPin
      : customerProfile?.proofRecoveryPin;
    if (!customerProfile?.customerId || !customerProfile?.tenantId || !proofTokenId || !proofPin) {
      setError("Recover one of your tickets with its PIN before adding an email address.");
      return;
    }
    setProfileEmailSaving(true);
    setError("");
    try {
      const updated = await tokenApi.updateCustomerEmail({
        tenantId: customerProfile.tenantId,
        customerId: customerProfile.customerId,
        tokenId: proofTokenId,
        recoveryPin: proofPin,
        email: profileEmailDraft.trim(),
      });
      const savedProfile = saveCustomerProfile(orgCode, {
        ...customerProfile,
        ...updated,
      });
      setCustomerProfile(savedProfile);
      setMessage("Email address saved for live token updates.");
      notifyToast("Email address saved for live token updates.", "success");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setProfileEmailSaving(false);
    }
  }

  async function handleSubmitFeedback(event) {
    event.preventDefault();
    if (!ticket?.id || ticket.status !== "COMPLETED") return;
    setError("");
    setFeedbackSubmitting(true);
    try {
      await feedbackApi.createForToken(ticket.id, {
        tenantId: ticket.tenantId,
        branchId: ticket.branchId,
        serviceId: ticket.serviceId,
        tokenId: ticket.id,
        customerId: ticket.customerId,
        overallRating: feedbackRating,
        comments: feedbackComment.trim() || null,
      }, ticket.tenantId);
      bookAnotherToken();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setFeedbackSubmitting(false);
    }
  }

  function bookAnotherToken() {
    if (!ticket || !["COMPLETED", "CANCELLED"].includes(ticket.status)) return;
    localStorage.removeItem(customerTicketKey(orgCode, user, ticket));
    ticketRef.current = null;
    setEta(null);
    setTicket(null);
    navigate(`/org/${encodeURIComponent(orgCode)}`);
  }

  function handleGpsCheckIn() {
    if (isTomorrowToken) {
      setError(futureCheckInNotice);
      return;
    }
    if (!ticket?.id || !gpsCheckInAvailable || !navigator.geolocation) {
      setError(gpsCheckInAvailable
        ? "Location access is not available in this browser."
        : "GPS check-in is not configured for this branch. Use the lobby QR instead.");
      return;
    }
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      runTicketAction(
        () => tokenApi.arrive(ticket.id, ticket.tenantId, {
          latitude: coords.latitude,
          longitude: coords.longitude,
        }),
        (updated) => updated.status === "READY"
          ? "Arrival verified via GPS! You are now in the active READY queue."
          : "Location verified. Complete the required document checklist before joining the READY queue."
      );
    }, (locationError) => setError(`Unable to verify your location: ${locationError.message}`), {
      enableHighAccuracy: true,
      timeout: 10000,
    });
  }

  async function enableBrowserNotifications() {
    if (!("Notification" in window)) {
      setNotificationPermission("unsupported");
      return;
    }
    try {
      const permission = await window.Notification.requestPermission();
      setNotificationPermission(permission);
      if (permission === "granted") setMessage("Browser turn alerts enabled.");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  const activeStep = ticket
    ? ticket.status === "NO_SHOW_GRACE" ? 1 : PROGRESS_STEPS.indexOf(ticket.status === "SERVING" ? "IN_SERVICE" : ticket.status)
    : -1;
  const isTurnCalled = ["CALLED", "SERVING", "IN_SERVICE"].includes(ticket?.status);
  const counterLabel = ticket?.counterLabel || (ticket?.counterId ? `Counter ${ticket.counterId}` : "the service counter");
  const readyTokens = (liveQueue.tokens || [])
    .filter((item) => ["SERVING", "IN_SERVICE", "CALLED", "READY", "RECOVERY_QUEUED", "BOOKED"].includes(item.status))
    .filter((item) => String(item.serviceId) === String(ticket?.serviceId))
    .sort((left, right) =>
      new Date(left.issuedAt).getTime() - new Date(right.issuedAt).getTime()
      || Number(left.id) - Number(right.id)
    );
  const ticketQueueIndex = readyTokens.findIndex((item) => String(item.id) === String(ticket?.id));
  const ticketComesAfter = (item) =>
    new Date(item.issuedAt).getTime() < new Date(ticket?.issuedAt).getTime()
    || (new Date(item.issuedAt).getTime() === new Date(ticket?.issuedAt).getTime()
      && Number(item.id) < Number(ticket?.id));
  const aheadCount = ticketQueueIndex >= 0
    ? ticketQueueIndex
    : readyTokens.filter((item) => ticketComesAfter(item)).length;
  const peopleAhead = isTurnCalled || ticket?.status === "COMPLETED" ? 0 : aheadCount;
  const tokensAhead = ticketQueueIndex >= 0
    ? readyTokens.slice(0, ticketQueueIndex)
    : readyTokens.filter(ticketComesAfter);
  const aheadCountForWait = tokensAhead.length;
  const averageServiceMinutes = Math.max(
    1,
    Number(eta?.emaServiceMinutes || serviceInfo?.avgServiceMins || 5)
  );
  const anotherTokenServing = (liveQueue.tokens || []).some((item) =>
    String(item.serviceId) === String(ticket?.serviceId)
    && String(item.id) !== String(ticket?.id)
    && ["SERVING", "IN_SERVICE"].includes(item.status)
  );
  const openCountersForService = Number(
    liveQueue.openCountersByService?.[String(ticket?.serviceId)] || 0
  );
  const estimatedWaitMinutes = isTurnCalled
    ? 0
    : Number(ticket?.estimatedWaitMins ?? Math.ceil(
      (anotherTokenServing
        ? Math.max(1, Math.ceil(averageServiceMinutes / 2))
        : 0)
      + (aheadCountForWait * averageServiceMinutes) / Math.max(1, openCountersForService)
    ));
  const estimatedWaitStart = estimatedWaitMinutes;
  const estimatedWaitEnd = estimatedWaitStart + averageServiceMinutes;
  const previousStatus = useRef({ tokenId: null, status: null });
  useEffect(() => {
    const sameToken = String(previousStatus.current.tokenId) === String(ticket?.id);
    const wasTurnCalled = sameToken
      && ["CALLED", "SERVING", "IN_SERVICE"].includes(previousStatus.current.status);
    if (isTurnCalled && !wasTurnCalled) {
      setTurnAlertDismissed(false);
      if ("Notification" in window && window.Notification.permission === "granted") {
        new window.Notification("It's your turn now", {
          body: `Please proceed immediately to ${counterLabel}!`,
        });
      }
      const AudioContextType = window.AudioContext || window.webkitAudioContext;
      if (navigator.vibrate) navigator.vibrate([180, 90, 180]);
      if (AudioContextType) {
        try {
          const audio = new AudioContextType();
          const oscillator = audio.createOscillator();
          const gain = audio.createGain();
          oscillator.type = "sine";
          oscillator.frequency.setValueAtTime(740, audio.currentTime);
          oscillator.frequency.setValueAtTime(980, audio.currentTime + 0.13);
          gain.gain.setValueAtTime(0.0001, audio.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.08, audio.currentTime + 0.025);
          gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.36);
          oscillator.connect(gain);
          gain.connect(audio.destination);
          oscillator.start();
          oscillator.stop(audio.currentTime + 0.38);
          oscillator.onended = () => audio.close();
        } catch (audioError) {
          console.info("Browser audio alert was unavailable.", audioError);
        }
      }
    }
    previousStatus.current = { tokenId: ticket?.id, status: ticket?.status };
  }, [ticket?.id, ticket?.status, isTurnCalled, counterLabel]);
  const activeJourneyStep = !ticket || ticket.status === "BOOKED"
    ? 0
    : ["HOLD_DOCS", "READY"].includes(ticket.status)
      ? 1
      : isTurnCalled || ticket.status === "NO_SHOW_GRACE"
        ? 2
        : ticket.status === "COMPLETED"
          ? 3
          : -1;
  const consoleStepDone = ticket ? [
    activeJourneyStep >= 0,
    activeJourneyStep >= 1,
    activeJourneyStep >= 2,
    ticket.status === "COMPLETED",
  ] : [];
  const nextAction = !ticket ? null
    : ticket.status === "NO_SHOW_GRACE"
      ? "Stepped away when your number was called? Re-enter the active queue fairly at Position + 2 without booking a new token."
      : getCustomerStatusMessage(ticket.status, peopleAhead + 1, ticket.counterLabel || ticket.counterId);
  const queueEventFeed = [
    ...queueStatusEvents,
    ...(liveQueue.notifications || [])
      .filter((notification) => String(notification.tokenId) === String(ticket?.id))
      .map((notification) => {
        const isArrivalEvent = notification.type === "ARRIVAL_VERIFIED"
          || notification.title === "Arrival verified";
        return {
          ...notification,
          message: isArrivalEvent
            ? getCustomerStatusMessage(ticket?.status, peopleAhead + 1, ticket?.counterLabel || ticket?.counterId)
            : notification.message,
        };
      }),
  ].sort((left, right) =>
    new Date(right.createdAt || 0).getTime() - new Date(left.createdAt || 0).getTime()
  ).slice(0, 10);
  const leaveNow = Boolean(
    ticket?.isRoamLocked
    && eta
    && Number(eta.predictedWaitMinutes) <= Number(travelMinutes) + 3
  );
  const todayStr = new Date().toLocaleDateString("en-CA");
  const visitDateStr = ticket?.scheduledDate
    || (ticket?.issuedAt ? String(ticket.issuedAt).slice(0, 10) : todayStr);
  const serviceDisplayName = serviceInfo?.serviceName
    || ticket?.serviceName
    || ticket?.serviceCode
    || "Queue Service";
  const isTomorrowToken = Boolean(ticket && visitDateStr > todayStr);
  const ticketVisitDateLabel = visitDateStr === todayStr
    ? `Today · ${visitDateStr}`
    : visitDateStr === formatLocalDateValue(new Date(Date.now() + 86400000))
      ? `Tomorrow · ${visitDateStr}`
      : visitDateStr || "Not available";
  const futureCheckInNotice = `Booked for Tomorrow (${visitDateStr}) — Arrival check-in & queue service will open tomorrow.`;

  return (
    <>
    <div className="container">
      <div className="page-header no-print">
        <div>
          <span className="badge badge-blue">{consoleMode ? "CUSTOMER CONSOLE" : "TICKET RECOVERY"}</span>
          <h1 className="page-title">{consoleMode ? "Customer Live Console" : "Find / Restore Closed Ticket"}</h1>
          <p className="page-subtitle">{consoleMode ? "Live status, next steps, and alerts for your queue visit." : "Closed your browser tab or switched phones? Enter your Token Number + 4-Digit Recovery PIN to restore your live ticket screen."}</p>
        </div>
        {consoleMode && ticket && (
          <button type="button" className="btn btn-outline" onClick={() => setRecoveryFormOpen((open) => !open)}>
            {recoveryFormOpen ? "Close Ticket Restore" : "Find / Restore Closed Ticket"}
          </button>
        )}
      </div>

      {error && <div className="alert alert-error no-print">{error}</div>}
      {message && <div className="alert alert-success no-print">{message}</div>}
      {consoleMode && <EmergencyAnnouncementBanner orgCode={orgCode || ticket?.orgCode || user?.orgCode} />}
      {isTurnCalled && (
        !turnAlertDismissed && <div className="customer-turn-overlay">
          <div className="turn-alert turn-alert-called customer-turn-full" role="alert" aria-live="assertive" aria-label="It is your turn">
            <BellRing size={28} />
            <div>
              <strong>YOUR TURN NOW</strong>
              <span>Please proceed immediately to {counterLabel}!</span>
            </div>
            <button type="button" className="btn btn-outline" onClick={() => setTurnAlertDismissed(true)}><X size={16} /> View Ticket</button>
          </div>
        </div>
      )}
      {ticket?.status === "NO_SHOW_GRACE" && (
        <section className="customer-missed-turn-banner" role="alert" aria-live="assertive">
          <BellRing size={26} />
          <div className="customer-missed-turn-copy">
            <strong>You were just called at {counterLabel}! Tap below within 15 minutes to reclaim your spot in the Recovery Queue.</strong>
            <span>Stepped away when your number was called? Re-enter the active queue fairly at Position + 2 without booking a new token.</span>
            {ticket.graceExpiresAt && (
              <span>Venue recovery window expires at {new Date(ticket.graceExpiresAt).toLocaleTimeString()}.</span>
            )}
          </div>
          {Number(ticket.recoveryCount || 0) < 1 && (
            <button type="button" className="btn btn-success" onClick={() => runTicketAction(
              () => v2Api.recoverMissed(ticket.id, ticket.tenantId),
              (updated) => `Turn reclaimed! Re-inserted into Recovery Queue at Position #${updated.queuePosition || updated.position || 1}.`
            )}>
              <RotateCcw size={15} /> Rejoin Recovery Queue
            </button>
          )}
        </section>
      )}
      {!isTurnCalled && turnAlert && (
        <div className={`turn-alert no-print ${turnAlert.type === "LEAVE_NOW" ? "turn-alert-warning" : "turn-alert-called"}`} role="alert">
          <BellRing size={22} />
          <div>
            <strong>{turnAlert.type === "LEAVE_NOW" ? "Your turn is approaching" : "Live Queue Update"}</strong>
            <span>{turnAlert.type === "ARRIVAL_VERIFIED" || turnAlert.title === "Arrival verified"
              ? getCustomerStatusMessage(ticket?.status, peopleAhead + 1, ticket?.counterLabel || ticket?.counterId)
              : turnAlert.message}</span>
          </div>
          <button type="button" aria-label="Dismiss turn alert" onClick={() => setTurnAlert(null)}><X size={18} /></button>
        </div>
      )}
      <div className="alert alert-info no-print live-queue-status" role="status">
        <span>
          Live queue: {liveQueue.ready} ready · {liveQueue.called} called · {liveQueue.inService} in service
          {queueConnected ? " · Live updates connected" : " · Refreshing every 2.5 seconds"}
        </span>
        {notificationPermission === "default" && (
          <button type="button" className="btn btn-outline btn-sm" onClick={enableBrowserNotifications}>Enable turn alerts</button>
        )}
        {notificationPermission === "denied" && <small>Browser notifications are blocked in your browser settings.</small>}
      </div>

      <div
        className={consoleMode ? "customer-console-layout" : "grid-2"}
        style={recoveryMode ? { display: "flex", flexDirection: "column" } : undefined}
      >
        {(!consoleMode || recoveryMode || recoveryFormOpen) && <div className="card no-print">
          <h2 className="card-title" style={{ marginBottom: 8 }}><Search size={18} /> Ticket Recovery</h2>
          <p className="muted-text" style={{ marginTop: 0 }}>Closed your browser tab or switched phones? Enter your Token Number + 4-Digit Recovery PIN to restore your live ticket screen.</p>
          <form noValidate onSubmit={handleRecover}>
            <div className="form-group">
              <label htmlFor="recoverOrgCode">Organization Code</label>
              <input id="recoverOrgCode" className="form-control" value={orgCode} onChange={(event) => setOrgCode(event.target.value.toUpperCase())} placeholder="e.g. CITY-HOSP" minLength="2" maxLength="32" pattern="[A-Za-z0-9-]{2,32}" title="Use 2-32 letters, numbers, or hyphens." required />
            </div>
            <div className="form-group">
              <label htmlFor="recoverTokenNo">Token Number</label>
              <input id="recoverTokenNo" className="form-control" value={tokenNumber} onChange={(event) => setTokenNumber(event.target.value.toUpperCase())} placeholder="e.g. GEN-003" maxLength="24" pattern="[A-Za-z0-9-]{1,24}" required />
            </div>
            <div className="form-group">
              <label htmlFor="recoverPin">4-Digit Recovery PIN</label>
              <input id="recoverPin" className="form-control" type="password" inputMode="numeric" minLength="4" maxLength="4" pattern="[0-9]{4}" title="Enter exactly 4 digits." value={recoveryPin} onChange={(event) => setRecoveryPin(event.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="e.g. 3003" required />
            </div>
            <button type="submit" className="btn btn-primary btn-full" disabled={loading}>
              <Search size={15} /> {loading ? "Searching..." : "Find / Restore Ticket"}
            </button>
          </form>
        </div>}

        <div className={`card ${consoleMode && ticket && !recoveryFormOpen ? "customer-console-card" : ""}`}>
          <h2 className="card-title" style={{ marginBottom: 16 }}>Live Ticket Companion</h2>
          {!ticket ? (
            <div className="empty-state">
              <div className="empty-state-icon"><Ticket size={44} /></div>
              <p className="muted-text" style={{ margin: 0 }}>No active ticket on this device.</p>
              {consoleMode && orgCode && (
                <div className="btn-row" style={{ justifyContent: "center" }}>
                  <Link className="btn btn-primary" to={`/org/${encodeURIComponent(orgCode)}`}>Book Token</Link>
                  <Link className="btn btn-outline" to={`/org/${encodeURIComponent(orgCode)}/recover`}>Recover Ticket</Link>
                </div>
              )}
            </div>
          ) : (
            <div>
              {consoleMode ? (
                <>
                  <div className="boarding-pass">
                    <div className="boarding-pass-main">
                      <div className="boarding-pass-heading">
                        <span className="boarding-pass-kicker">QUEUEWISE · LIVE CUSTOMER PASS</span>
                        <StatusBadge status={ticket.status} />
                      </div>
                      <span className="boarding-pass-label">YOUR TOKEN</span>
                      <div className="boarding-pass-number">{ticket.tokenNumber}</div>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, margin: "12px 0" }}>
                        <span>Scheduled Visit Date</span>
                        <strong>{ticketVisitDateLabel}</strong>
                      </div>
                      <div className="boarding-pass-pin">
                        <span><small>4-Digit Recovery PIN</small>                        <strong>{ticket.recoveryPin || recoveryPin || "Unavailable"}</strong></span>
                        <button type="button" className="btn btn-outline btn-sm" onClick={handleCopyPin} disabled={!ticket.recoveryPin && !recoveryPin}><Copy size={14} /> Copy</button>
                      </div>
                      <p className="recovery-pin-helper">
                        Save this 4-digit PIN — if you close your browser or switch phones, use Token No + PIN in &apos;Recover Ticket&apos; to reopen your live pass.
                      </p>
                      <small>{ticket.organizationName || orgCode || "QueueWise Pro"} · Keep this pass available during your visit.</small>
                    </div>
                    <div className="boarding-pass-stub">
                      <QRCodeSVG value={`queuewise:${orgCode}:${ticket.id || ticket.tokenNumber}`} size={104} bgColor="#ffffff" fgColor="#1e1b4b" />
                      <span>LIVE TICKET</span>
                      <small>{ticket.counterLabel || "Counter pending"}</small>
                    </div>
                  </div>
                </>
              ) : (
                <div className="ticket-box">
                  <div className="muted-text">TOKEN NUMBER</div>
                  <div className="ticket-box-number">{ticket.tokenNumber}</div>
                  <StatusBadge status={ticket.status} />
                </div>
              )}

              {consoleMode ? (
                <>
                  <div className="customer-journey" aria-label="Queue visit journey">
                    {["Booked", "Arrived (READY)", "Counter Called", "Completed"].map((step, index) => {
                      const JourneyIcon = [Ticket, QrCode, ClipboardCheck, MapPin][index];
                      return (
                        <div key={step} className={`customer-journey-step ${consoleStepDone[index] ? "complete" : ""} ${activeJourneyStep === index ? "current" : ""}`}>
                          <span>{consoleStepDone[index] ? <CheckCircle2 size={16} /> : <JourneyIcon size={16} />}</span>
                          <small>Step {index + 1}: {step}</small>
                        </div>
                      );
                    })}
                  </div>
                  <div className={`customer-next-action ${isTurnCalled ? "customer-next-turn" : ""} ${ticket.status === "HOLD_DOCS" ? "customer-next-docs" : ""}`} role="status">
                    <strong>Your Next Action</strong>
                    <span>{nextAction}</span>
                  </div>
                </>
              ) : (
                <div className="queue-progress" aria-label="Ticket progress">
                  {PROGRESS_STEPS.map((step, index) => (
                    <div key={step} className={index <= activeStep ? "queue-progress-step active" : "queue-progress-step"}>
                      <span>{index < activeStep ? <CheckCircle2 size={16} /> : index + 1}</span>
                      <small>{step.replace("_", " ")}</small>
                    </div>
                  ))}
                </div>
              )}

              <div className="detail-row"><span>Service</span><strong>{serviceDisplayName}</strong></div>
              <div className="detail-row"><span>Counter</span><strong>{ticket.counterLabel || ticket.counterId || "Not assigned yet"}</strong></div>
              <div className="detail-row"><span>Recovery PIN</span><strong>{ticket.recoveryPin || recoveryPin || "Unavailable"}</strong></div>
              {ticket.status !== "CANCELLED" && ticket.status !== "COMPLETED" && (
                <div className="detail-row"><span>Queue Position</span><strong>#{peopleAhead} ahead in queue</strong></div>
              )}
              {ticket.status !== "CANCELLED" && ticket.status !== "COMPLETED" && (
                <div className="detail-row"><span>Scheduled Visit Date</span><strong>{ticketVisitDateLabel}</strong></div>
              )}
              {ticket.status !== "CANCELLED" && <div className="detail-row"><span>People Ahead</span><strong>{peopleAhead}</strong></div>}
              {ticket.status === "CANCELLED" && (
                <div className="alert alert-warning cancelled-ticket-banner" role="status">
                  <strong>Token Cancelled — No Active Timing</strong>
                  <span>Recovery PIN: {ticket.recoveryPin || recoveryPin || "Unavailable"}</span>
                  <button type="button" className="btn btn-outline btn-sm" onClick={handleCopyPin} disabled={!ticket.recoveryPin && !recoveryPin}>
                    <Copy size={14} /> Copy PIN
                  </button>
                </div>
              )}
              {ticket.status !== "CANCELLED" && ticket.status !== "COMPLETED" && eta && (
                <div className="alert alert-info" style={{ flexDirection: "column", alignItems: "flex-start", gap: 4, marginTop: 16 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700 }}>
                    <Clock size={16} /> Estimated wait: ~{estimatedWaitMinutes} mins
                  </div>
                  <div className="boarding-pass-eta" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 12px" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <Clock size={15} /> Estimated window: <strong>{ticket.expectedStart && ticket.expectedEnd
                        ? `${formatLocalTime(ticket.expectedStart)} – ${formatLocalTime(ticket.expectedEnd)}`
                        : formatEtaWindow(estimatedWaitStart, estimatedWaitEnd)}</strong>
                    </span>
                    <span aria-hidden="true">•</span>
                    <span>{ticketVisitDateLabel}</span>
                    <span aria-hidden="true">•</span>
                    <small>{eta.confidencePct}% confidence</small>
                  </div>
                </div>
              )}

              {consoleMode && ticket.status === "CANCELLED" && (
                <section className="card no-print" style={{ marginTop: 16, padding: 14 }}>
                  <h3 className="card-title">Restore Cancelled Ticket</h3>
                  <p className="muted-text">Enter the 4-digit Recovery PIN to return this token to the queue.</p>
                  <form noValidate onSubmit={handleRestoreCancelled}>
                    <div className="form-group">
                      <label htmlFor="restoreCancelledPin">Recovery / Restore PIN</label>
                      <input id="restoreCancelledPin" className="form-control" type="password" inputMode="numeric" minLength="4" maxLength="4" pattern="[0-9]{4}" title="Enter exactly 4 digits." value={restorePin} onChange={(event) => setRestorePin(event.target.value.replace(/\D/g, "").slice(0, 4))} required />
                    </div>
                    <button type="submit" className="btn btn-primary">Restore Cancelled Ticket</button>
                  </form>
                </section>
              )}

              {serviceInfo && (
                <section className="card" style={{ marginTop: 16, padding: 14 }}>
                  <h3 className="card-title">Required &amp; Optional Documents Checklist</h3>
                  <p className="muted-text">Keep these documents ready for {serviceInfo.serviceName || "your service"}. Your selections are local until you confirm submission.</p>
                  {[...documentNames(serviceInfo.requiredDocsJson || serviceInfo.requiredDocs), ...documentNames(serviceInfo.optionalDocsJson || serviceInfo.optionalDocs)].map((documentName) => {
                    const required = documentNames(serviceInfo.requiredDocsJson || serviceInfo.requiredDocs).includes(documentName);
                    return (
                      <label key={documentName} className="checkbox-row">
                        <input type="checkbox" checked={selectedDocuments.includes(documentName)} onChange={() => toggleDocument(documentName)} />
                        {documentName} {required ? "(Required)" : "(Optional)"}
                      </label>
                    );
                  })}
                  <button type="button" className="btn btn-primary" onClick={handleVerifyDocuments}>Confirm &amp; Submit Documents</button>
                </section>
              )}

              {isTomorrowToken && (
                <div className="alert alert-info" role="status" style={{ marginTop: 16 }}>
                  {futureCheckInNotice}
                </div>
              )}
              {ticket.status === "BOOKED" && !isTomorrowToken && (
                <section className="card" style={{ marginTop: 16, padding: 14 }}>
                  <h3 className="card-title"><MapPin size={16} /> Arrival Check-In</h3>
                  <div className="form-group">
                    <label htmlFor="ticketArrivalQr">Scanned lobby QR value</label>
                    <input id="ticketArrivalQr" className="form-control" value={arrivalQr} onChange={(event) => setArrivalQr(event.target.value)} placeholder="Paste or enter the rotating QR code" />
                  </div>
                  <video ref={qrVideoRef} className="customer-qr-preview" autoPlay playsInline aria-label="Lobby QR camera preview" style={{ display: isScanningQr ? "block" : "none" }} />
                  <div className="btn-row">
                    {consoleMode && <button type="button" className="btn btn-outline" onClick={handleFillLobbyQr} disabled={!ticket.branchId}>Use Current Demo QR</button>}
                    <button type="button" className="btn btn-success" onClick={isScanningQr ? stopQrScanner : handleVerifyLobbyQr}>
                      {isScanningQr ? "Stop QR Scan" : "Verify Lobby QR"}
                    </button>
                    {gpsCheckInAvailable && <button type="button" className="btn btn-outline" onClick={handleGpsCheckIn}>Verify GPS (within 150m)</button>}
                  </div>
                </section>
              )}

              {leaveNow && (
                <div className="alert alert-warning" role="status">
                  Leave now — your return travel buffer is active.
                </div>
              )}
              {consoleMode && queueEventFeed.length > 0 && (
                <section className="customer-notification-timeline" aria-label="Live queue events and notifications">
                  <h3>Live Queue Events &amp; Notifications</h3>
                  {queueEventFeed.map((event) => (
                      <article key={event.id} className="customer-timeline-item">
                        <span className="timeline-dot" />
                        <div><strong>{event.title}</strong><p>{event.message}</p><time>{event.createdAt ? new Date(event.createdAt).toLocaleString() : "Just now"}</time></div>
                      </article>
                    ))}
                </section>
              )}
              {ticket.status === "READY" && (
                <section className="card" style={{ marginTop: 16, padding: 14 }}>
                  <h3 className="card-title">Roam-Free Shield</h3>
                  <label htmlFor="travelBuffer">Return travel time: {travelMinutes} minutes</label>
                  <input id="travelBuffer" type="range" min="1" max="60" value={travelMinutes} onChange={(event) => setTravelMinutes(Number(event.target.value))} style={{ width: "100%" }} />
                  <button type="button" className="btn btn-outline" onClick={() => runTicketAction(
                    () => v2Api.setRoamLock(ticket.id, ticket.isRoamLocked ? 0 : travelMinutes, !ticket.isRoamLocked, ticket.tenantId),
                    ticket.isRoamLocked ? "Welcome back! Marked ON-SITE and ready for call." : `Roam-Free Shield active (${travelMinutes}m buffer). We will alert you when to return!`
                  )}>{ticket.isRoamLocked ? "Return On-Site" : "Lock Roam-Free"}</button>
                </section>
              )}

              <div className="btn-row no-print" style={{ marginTop: 16 }}>
                {ticket.status === "READY" && Number(ticket.snoozeCount || 0) < 2 && (
                  <button type="button" className="btn btn-outline" onClick={() => runTicketAction(
                    () => v2Api.snooze(ticket.id, ticket.tenantId),
                    (updated) => `Snoozed! Moved back 3 spots safely (${Math.max(0, 2 - Number(updated.snoozeCount || 0))} snoozes remaining).`
                  )}>+10m Smart Snooze ({2 - Number(ticket.snoozeCount || 0)} left)</button>
                )}
                {consoleMode && ["BOOKED", "READY", "HOLD_DOCS", "RECOVERY_QUEUED", "NO_SHOW_GRACE"].includes(ticket.status) && (
                  <button type="button" className="btn btn-danger" onClick={handleCancelTicket}>Cancel / Delete My Token</button>
                )}
                {consoleMode && ticket.status === "CANCELLED" && (
                  <button type="button" className="btn btn-primary" onClick={bookAnotherToken}>Book Another Token</button>
                )}
                <button type="button" className="btn btn-dark" onClick={() => window.print()}>
                  <Printer size={15} /> Print Ticket
                </button>
                {ticket.id && !consoleMode && (
                  <Link
                    to={`/org/${encodeURIComponent(orgCode)}/feedback?tokenId=${ticket.id}&tenantId=${ticket.tenantId}`}
                    className="btn btn-outline"
                  >
                    Leave Feedback
                  </Link>
                )}
              </div>
              {consoleMode && ticket.status === "COMPLETED" && (
                <section className="customer-feedback-card" aria-labelledby="completed-ticket-title">
                  <h3 id="completed-ticket-title"><CheckCircle2 size={20} /> Service Completed — Token Closed</h3>
                  <p className="muted-text" style={{ margin: 0 }}>Your completed visit is saved in My Visit History. Rate your service before booking another token.</p>
                  <form onSubmit={handleSubmitFeedback}>
                    <div className="form-group">
                      <span className="form-label">Rate Your Service (1–5 Stars)</span>
                      <div role="group" aria-label="Rate your service" style={{ display: "flex", gap: 4 }}>
                        {[1, 2, 3, 4, 5].map((rating) => (
                          <button
                            key={rating}
                            type="button"
                            aria-label={`${rating} star${rating === 1 ? "" : "s"}`}
                            aria-pressed={feedbackRating === rating}
                            onClick={() => setFeedbackRating(rating)}
                            style={{ border: 0, background: "transparent", color: rating <= feedbackRating ? "#b45309" : "#94a3b8", fontSize: 26, cursor: "pointer", padding: "2px 5px" }}
                          >
                            ★
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="form-group">
                      <label htmlFor="completedFeedbackComment">Optional Comment</label>
                      <textarea
                        id="completedFeedbackComment"
                        className="form-control"
                        rows="3"
                        maxLength="500"
                        value={feedbackComment}
                        onChange={(event) => setFeedbackComment(event.target.value)}
                      />
                    </div>
                    <div className="btn-row">
                      <button type="submit" className="btn btn-primary" disabled={feedbackSubmitting}>
                        {feedbackSubmitting ? "Submitting..." : "Submit Feedback"}
                      </button>
                      <button type="button" className="btn btn-outline" onClick={bookAnotherToken}>
                        Done / Book Next Token
                      </button>
                    </div>
                  </form>
                </section>
              )}
            </div>
          )}
        </div>
      </div>
      {consoleMode && (
        <section className="card" aria-labelledby="my-visit-history-title">
          <h2 id="my-visit-history-title" className="card-title">My Visit History</h2>
          {customerProfile && !customerProfile.email && (
            <form className="card" style={{ margin: "0 0 16px", padding: 14 }} onSubmit={handleSaveProfileEmail}>
              <h3 className="card-title">Add an email for live updates</h3>
              <p className="muted-text">Your email is not on file. Add it to receive token status notifications.</p>
              <div className="form-group">
                <label htmlFor="customerProfileEmail">Email Address (for Live Token Updates)</label>
                <input
                  id="customerProfileEmail"
                  className="form-control"
                  type="email"
                  maxLength="150"
                  autoComplete="email"
                  value={profileEmailDraft}
                  onChange={(event) => setProfileEmailDraft(event.target.value)}
                  required
                />
              </div>
              <button type="submit" className="btn btn-primary" disabled={profileEmailSaving}>
                {profileEmailSaving ? "Saving..." : "Save Email Address"}
              </button>
            </form>
          )}
          {customerProfile?.email && (
            <p className="muted-text">Live token updates are associated with {customerProfile.email}.</p>
          )}
          {!customerProfile ? (
            <p className="muted-text">Recover a ticket with its 4-digit PIN to securely load your verified customer profile and personal visit history.</p>
          ) : visitHistoryLoading ? (
            <p className="muted-text">Loading your visits…</p>
          ) : visitHistoryError ? (
            <p className="alert alert-error" role="alert">{visitHistoryError}</p>
          ) : visitHistory.length === 0 ? (
            <p className="muted-text">No visit history was found for this customer.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Token No</th><th>Service</th><th>Scheduled Date</th><th>Time</th><th>Status</th><th>Rating Given</th></tr>
                </thead>
                <tbody>
                  {visitHistory.map((visit) => (
                    <tr key={visit.tokenId}>
                      <td>{visit.tokenNumber}</td>
                      <td>{visit.serviceName}</td>
                      <td>{visit.scheduledDate}</td>
                      <td>{formatLocalTime(visit.time)}</td>
                      <td><StatusBadge status={visit.status} /></td>
                      <td>{visit.ratingGiven == null ? "Not rated" : `${"★".repeat(Number(visit.ratingGiven))} ${visit.ratingGiven}/5`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
    {ticket && createPortal(
      <section id="printable-token-slip" aria-label="Printable token receipt">
        <div className="print-slip-organization">{ticket.organizationName || orgCode || "QueueWise Pro"}</div>
        <div className="print-slip-section">
          <span className="print-slip-label">Branch</span>
          <strong>{ticket.branchName || branchInfo?.name || "Branch"}</strong>
        </div>
        <div className="print-slip-section">
          <span className="print-slip-label">Token No</span>
          <strong className="print-slip-token">{ticket.tokenNumber}</strong>
        </div>
        <div className="print-slip-section">
          <span className="print-slip-label">Service</span>
          <strong>{serviceDisplayName}</strong>
        </div>
        <div className="print-slip-section">
          <span className="print-slip-label">Scheduled Visit Date</span>
          <strong>{ticketVisitDateLabel}</strong>
        </div>
        <div className="print-slip-section">
          <span className="print-slip-label">Estimated Wait / Window</span>
          <strong>{["CANCELLED", "COMPLETED"].includes(ticket.status)
            ? "No active ETA"
            : `~${estimatedWaitMinutes} minutes · ${ticket.expectedStart && ticket.expectedEnd
              ? `${formatLocalTime(ticket.expectedStart)} – ${formatLocalTime(ticket.expectedEnd)}`
              : formatEtaWindow(estimatedWaitStart, estimatedWaitEnd)}`}</strong>
        </div>
        <div className="print-slip-section">
          <span className="print-slip-label">Visitor Name</span>
          <strong>{ticket.visitorName || customerProfile?.fullName || "Visitor"}</strong>
        </div>
        <div className="print-slip-section">
          <span className="print-slip-label">Phone Number</span>
          <strong>{ticket.phoneNumber || customerProfile?.phone || "Not provided"}</strong>
        </div>
        <div className="print-slip-section">
          <span className="print-slip-label">Issued Time</span>
          <strong>{ticket.bookedAt
            ? new Date(ticket.bookedAt).toLocaleString()
            : ticket.issuedAt ? new Date(ticket.issuedAt).toLocaleString() : new Date().toLocaleString()}</strong>
        </div>
        <div className="print-slip-section">
          <span className="print-slip-label">Status</span>
          <strong>{ticket.status || "BOOKED"}</strong>
        </div>
        <div className="print-slip-section">
          <span className="print-slip-label">4-Digit Recovery PIN</span>
          <strong>{ticket.recoveryPin || recoveryPin || "Unavailable"}</strong>
        </div>
      </section>,
      document.body
    )}
    </>
  );
}
