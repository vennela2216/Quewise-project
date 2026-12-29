import { useState, useEffect, useRef } from "react";
import { CheckCircle2, Clock, Play, PhoneCall, Search, ShieldAlert } from "lucide-react";
import { dispatchApi } from "../api/dispatchApi.js";
import { queueApi } from "../api/queueApi.js";
import { tenantBranchApi } from "../../dev1-auth-admin/api/tenantBranchApi.js";
import { counterApi } from "../../dev2-services-counters/api/counterApi.js";
import { serviceApi } from "../../dev2-services-counters/api/serviceApi.js";
import { getUser } from "../../dev1-auth-admin/utils/session.js";
import httpClient, { getErrorMessage } from "../../../shared/api/httpClient.js";
import useActionStatus from "../../../shared/hooks/useActionStatus.js";
import { v2Api } from "../../../shared/api/v2Api.js";
import { useQueueSocket } from "../../../shared/hooks/useQueueSocket.js";
import StatusBadge from "../../../shared/components/StatusBadge.jsx";
import { analyticsApi } from "../../dev4-analytics-feedback/api/analyticsApi.js";

function ShiftRing({ label, value, max, suffix = "" }) {
  const radius = 30;
  const circumference = 2 * Math.PI * radius;
  const numericValue = Number(value || 0);
  const progress = Math.min(1, numericValue / Math.max(1, max));
  return (
    <div className="shift-ring-card">
      <svg viewBox="0 0 76 76" role="img" aria-label={`${label}: ${numericValue}${suffix}`}>
        <circle className="shift-ring-track" cx="38" cy="38" r={radius} />
        <circle
          className="shift-ring-progress"
          cx="38"
          cy="38"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - progress)}
        />
        <text x="38" y="42" textAnchor="middle">{numericValue}{suffix}</text>
      </svg>
      <strong>{label}</strong>
    </div>
  );
}

export default function StaffConsolePage() {
  const user = getUser();
  const tenantId = user?.tenantId || 1;
  const userBranchId = user?.branchId ?? "";

  const [branches, setBranches] = useState([]);
  const [activeBranchId, setActiveBranchId] = useState(
    userBranchId === "" ? "" : String(userBranchId)
  );
  const [services, setServices] = useState([]);
  const [counters, setCounters] = useState([]);
  const [stats, setStats] = useState({ totalTokens: 0, booked: 0, ready: 0, called: 0, inService: 0, completed: 0 });
  const [selectedCounter, setSelectedCounter] = useState("");
  const [selectedService, setSelectedService] = useState("");
  const serviceManuallySelected = useRef(false);
  const [resetServiceId, setResetServiceId] = useState("");
  const [queueFilter, setQueueFilter] = useState("ALL");
  const [queueServiceFilter, setQueueServiceFilter] = useState("");
  const [queueSearch, setQueueSearch] = useState("");
  const [currentToken, setCurrentToken] = useState(null);
  const [completedTokenForUndo, setCompletedTokenForUndo] = useState(null);
  const [emergencyReason, setEmergencyReason] = useState("Medical emergency");
  const [priorityTier, setPriorityTier] = useState("SENIOR_CITIZEN");
  const [transferServiceId, setTransferServiceId] = useState("");
  const [nextCallCountdown, setNextCallCountdown] = useState(0);
  const [nextCallCountdownTotal, setNextCallCountdownTotal] = useState(15);
  const [undoSecondsLeft, setUndoSecondsLeft] = useState(0);
  const [shiftPeriod, setShiftPeriod] = useState("TODAY");
  const [shiftAnalytics, setShiftAnalytics] = useState(null);
  const [shiftAnalyticsError, setShiftAnalyticsError] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useActionStatus();
  const selectedCounterData = counters.find((counter) => String(counter.id) === String(selectedCounter));
  const selectedServiceRecord = services.find((service) => String(service.id) === String(selectedService));
  const effectiveTenantId = selectedCounterData?.tenantId ?? selectedServiceRecord?.tenantId ?? tenantId;
  const validActiveBranch = branches.find((branch) => String(branch.id) === String(activeBranchId));
  const effectiveBranchId = selectedCounterData?.branchId
    ?? validActiveBranch?.id
    ?? branches[0]?.id
    ?? activeBranchId;
  const effectiveServiceId = selectedService || selectedCounterData?.serviceId;
  const branchServices = services.filter((service) =>
    Number(service.tenantId) === Number(effectiveTenantId)
    && effectiveBranchId !== ""
    && Number(service.branchId) === Number(effectiveBranchId)
    && service.isActive !== false
  );
  const { data: liveQueue, refresh: refreshLiveQueue } = useQueueSocket(
    effectiveBranchId || 0, effectiveTenantId, 2500
  );

  function persistActiveBranch(branchIdToSave) {
    const currentUser = getUser();
    if (!currentUser || branchIdToSave == null) return;
    localStorage.setItem("qw_user", JSON.stringify({
      ...currentUser,
      branchId: Number(branchIdToSave),
    }));
  }

  async function loadAll() {
    setError("");
    try {
      const [branchList, srvList, cntList] = await Promise.all([
        tenantBranchApi.getBranchesByTenant(tenantId),
        serviceApi.fetchAll().catch(() => []),
        counterApi.fetchAll().catch(() => []),
      ]);
      const activeBranches = Array.isArray(branchList)
        ? branchList.filter((branch) => branch.isActive !== false)
        : [];
      const tenantServices = Array.isArray(srvList)
        ? srvList.filter((item) => Number(item.tenantId) === Number(effectiveTenantId)
          && item.isActive !== false)
        : [];
      const tenantCounters = Array.isArray(cntList)
        ? cntList.filter((item) => Number(item.tenantId) === Number(tenantId)
          && item.isActive !== false
          && (item.branchId == null
            || activeBranches.some((branch) => String(branch.id) === String(item.branchId))))
        : [];
      const existingCounter = tenantCounters.find((counter) =>
        String(counter.id) === String(selectedCounter)
      );
      const currentBranchExists = activeBranches.some((branch) =>
        String(branch.id) === String(activeBranchId)
      );
      const firstCounterBranchId = tenantCounters.find((counter) =>
        counter.branchId != null
        && activeBranches.some((branch) => String(branch.id) === String(counter.branchId))
      )?.branchId;
      const targetBranch = existingCounter?.branchId
        ?? (currentBranchExists ? activeBranchId : firstCounterBranchId ?? activeBranches[0]?.id);
      const branchCounter = tenantCounters.find((counter) =>
        String(counter.branchId) === String(targetBranch)
      ) || tenantCounters.find((counter) => counter.branchId == null);
      const counterToSelect = existingCounter ?? branchCounter;
      const resolvedBranchId = counterToSelect?.branchId ?? targetBranch ?? "";

      const live = resolvedBranchId
        ? await queueApi.getLiveQueue(resolvedBranchId, effectiveTenantId).catch(() => null)
        : null;
      setBranches(activeBranches);
      setServices(tenantServices);
      setCounters(tenantCounters);
      if (activeBranches.length === 0) {
        setActiveBranchId("");
        setSelectedCounter("");
        setSelectedService("");
      } else if (resolvedBranchId !== "") {
        const healed = !currentBranchExists;
        setActiveBranchId(String(resolvedBranchId));
        if (healed) persistActiveBranch(resolvedBranchId);
        setSelectedCounter(counterToSelect ? String(counterToSelect.id) : "");
      }
      if (live) {
        setStats(live);
        if (!selectedService && !serviceManuallySelected.current) {
          const resolvedBranchServices = tenantServices.filter((service) =>
            Number(service.branchId) === Number(resolvedBranchId)
          );
          const firstReadyToken = (live.tokens || []).find((token) =>
            ["READY", "RECOVERY_QUEUED"].includes(String(token.status).toUpperCase())
            && resolvedBranchServices.some((service) => String(service.id) === String(token.serviceId))
          );
          const defaultServiceId = firstReadyToken?.serviceId
            ?? (resolvedBranchServices.some((service) =>
              String(service.id) === String(counterToSelect?.serviceId)
            ) ? counterToSelect?.serviceId : resolvedBranchServices[0]?.id);
          if (defaultServiceId != null) setSelectedService(String(defaultServiceId));
        }
      }
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  function handleBranchChange(event) {
    const nextBranchId = event.target.value;
    const nextCounter = counters.find((counter) =>
      String(counter.branchId) === String(nextBranchId)
    ) || counters.find((counter) => counter.branchId == null);
    setActiveBranchId(nextBranchId);
    setSelectedCounter(nextCounter ? String(nextCounter.id) : "");
    setSelectedService("");
    serviceManuallySelected.current = false;
    setCurrentToken(null);
    persistActiveBranch(nextBranchId);
  }

  function handleCounterChange(event) {
    const nextCounter = counters.find((counter) =>
      String(counter.id) === String(event.target.value)
    );
    if (String(nextCounter?.branchId) !== String(selectedCounterData?.branchId)) {
      serviceManuallySelected.current = false;
      setSelectedService("");
    }
    setSelectedCounter(event.target.value);
    setCurrentToken(null);
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!branches.length) return;
    const counterBranch = branches.find((branch) =>
      String(branch.id) === String(selectedCounterData?.branchId)
    );
    const activeBranch = branches.find((branch) =>
      String(branch.id) === String(activeBranchId)
    );
    const nextBranch = counterBranch || activeBranch || branches[0];
    if (String(nextBranch.id) !== String(activeBranchId)) {
      setActiveBranchId(String(nextBranch.id));
      persistActiveBranch(nextBranch.id);
    }
  }, [branches, activeBranchId, selectedCounterData?.branchId]);

  useEffect(() => {
    let cancelled = false;
    async function loadShiftAnalytics() {
      if (!effectiveBranchId) return;
      try {
        const result = await analyticsApi.dashboard(effectiveBranchId || 0, { period: shiftPeriod });
        if (!cancelled) {
          setShiftAnalytics(result);
          setShiftAnalyticsError("");
        }
      } catch (requestError) {
        if (!cancelled) setShiftAnalyticsError(getErrorMessage(requestError));
      }
    }
    loadShiftAnalytics();
    return () => { cancelled = true; };
  }, [effectiveBranchId, shiftPeriod]);

  useEffect(() => {
    setStats(liveQueue);
    const active = (liveQueue.tokens || []).find((token) =>
      String(token.counterId) === String(selectedCounter)
      && ["CALLED", "IN_SERVICE", "SERVING"].includes(String(token.status).toUpperCase())
    );
    setCurrentToken(active || null);
  }, [liveQueue, selectedCounter]);

  useEffect(() => {
    if (nextCallCountdown <= 0) return undefined;
    const timer = window.setTimeout(() => {
      setNextCallCountdown((seconds) => Math.max(0, seconds - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [nextCallCountdown]);

  useEffect(() => {
    if (undoSecondsLeft <= 0) {
      setCompletedTokenForUndo(null);
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setUndoSecondsLeft((seconds) => Math.max(0, seconds - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [undoSecondsLeft]);

  useEffect(() => {
    if (resetServiceId && !branchServices.some((service) => String(service.id) === String(resetServiceId))) {
      setResetServiceId("");
    }
    if (queueServiceFilter && !branchServices.some((service) => String(service.id) === String(queueServiceFilter))) {
      setQueueServiceFilter("");
    }
  }, [activeBranchId, branchServices, resetServiceId, queueServiceFilter]);

  const queueTokensToday = (liveQueue.tokens || [])
    .filter((token) => ["BOOKED", "READY", "RECOVERY_QUEUED", "HOLD_DOCS"].includes(token.status))
    .sort((left, right) =>
      Number(right.effectivePriorityScore || 0) - Number(left.effectivePriorityScore || 0)
      || new Date(left.issuedAt).getTime() - new Date(right.issuedAt).getTime()
      || Number(left.id) - Number(right.id)
    );
  const readyVisitors = queueTokensToday
    .filter((token) => ["READY", "RECOVERY_QUEUED"].includes(token.status));
  useEffect(() => {
    const selectedServiceIsAvailable = branchServices.some(
      (service) => String(service.id) === String(selectedService)
    );
    if (serviceManuallySelected.current && selectedServiceIsAvailable) return;

    const firstReadyVisitor = readyVisitors.find((token) =>
      branchServices.some((service) => String(service.id) === String(token.serviceId))
    );
    if (firstReadyVisitor) {
      if (String(firstReadyVisitor.serviceId) !== String(selectedService)) {
        setSelectedService(String(firstReadyVisitor.serviceId));
      }
      return;
    }
    if (selectedServiceIsAvailable) return;

    const fallbackServiceId = selectedCounterData?.serviceId != null
      && branchServices.some((service) => String(service.id) === String(selectedCounterData.serviceId))
      ? selectedCounterData.serviceId
      : branchServices[0]?.id;
    const nextServiceId = firstReadyVisitor?.serviceId ?? fallbackServiceId;
    if (nextServiceId == null) {
      if (selectedService) setSelectedService("");
      return;
    }
    if (String(nextServiceId) !== String(selectedService)) {
      setSelectedService(String(nextServiceId));
    }
  }, [
    branchServices,
    readyVisitors,
    selectedCounterData?.serviceId,
    selectedService,
  ]);
  const visibleWaitingTokens = queueTokensToday.filter((token) => {
    const isRoaming = Boolean(token.isRoamLocked && token.roamUntil && new Date(token.roamUntil).getTime() > Date.now());
    const awaitingArrival = token.status === "BOOKED";
    const isPriority = token.priorityTier && token.priorityTier !== "REGULAR";
    if (queueFilter === "ONSITE" && (isRoaming || awaitingArrival)) return false;
    if (queueFilter === "ROAMING" && !isRoaming) return false;
    if (queueFilter === "PRIORITY" && !isPriority) return false;
    if (queueServiceFilter && String(token.serviceId) !== String(queueServiceFilter)) return false;
    const service = services.find((item) => String(item.id) === String(token.serviceId));
    const needle = queueSearch.trim().toLowerCase();
    return !needle
      || String(token.tokenNumber || "").toLowerCase().includes(needle)
      || String(token.visitorNameMasked || "").toLowerCase().includes(needle)
      || String(service?.serviceName || "").toLowerCase().includes(needle);
  });

  function waitAheadMinutes(token) {
    const service = services.find((item) => String(item.id) === String(token.serviceId));
    const average = Math.max(1, Number(service?.avgServiceMins || 8));
    const isRoaming = (candidate) => Boolean(
      candidate.isRoamLocked
      && candidate.roamUntil
      && new Date(candidate.roamUntil).getTime() > Date.now()
    );
    const eligibleAhead = readyVisitors.filter((candidate) =>
      String(candidate.serviceId) === String(token.serviceId)
      && String(candidate.id) !== String(token.id)
      && !isRoaming(candidate)
      && (
        Number(candidate.effectivePriorityScore || 0) > Number(token.effectivePriorityScore || 0)
        || (Number(candidate.effectivePriorityScore || 0) === Number(token.effectivePriorityScore || 0)
          && (new Date(candidate.issuedAt).getTime() < new Date(token.issuedAt).getTime()
            || (new Date(candidate.issuedAt).getTime() === new Date(token.issuedAt).getTime()
              && Number(candidate.id) < Number(token.id))))
      )
    ).length;
    const serving = (liveQueue.tokens || []).some((candidate) =>
      String(candidate.serviceId) === String(token.serviceId)
      && String(candidate.id) !== String(token.id)
      && ["CALLED", "SERVING", "IN_SERVICE"].includes(candidate.status)
    );
    const openCounters = counters.filter((counter) =>
      String(counter.serviceId) === String(token.serviceId)
      && Number(counter.branchId) === Number(effectiveBranchId)
      && String(counter.status).toUpperCase() === "OPEN"
    ).length;
    return Math.ceil((serving ? Math.ceil(average / 2) : 0)
      + (eligibleAhead * average) / Math.max(1, openCounters));
  }

  async function handleOpenShift() {
    setError(""); setSuccess("");
    try {
      const result = await v2Api.openShift(selectedCounter, effectiveBranchId, effectiveServiceId, effectiveTenantId);
      const firstToken = result.calledToken?.id ? result.calledToken : null;
      setCurrentToken(firstToken);
      setSuccess(firstToken
        ? `Shift started at ${selectedCounterData?.counterLabel || `Counter ${selectedCounter}`} — Now calling Token ${firstToken.tokenNumber}.`
        : `Shift started at ${selectedCounterData?.counterLabel || `Counter ${selectedCounter}`} — no READY token is waiting.`);
      await Promise.all([loadAll(), refreshLiveQueue()]);
    } catch (err) {
      const message = getErrorMessage(err);
      if (/counter.*already occupied|counter already has an active token/i.test(message)) {
        await Promise.all([loadAll(), refreshLiveQueue()]);
      }
      setError(message);
    }
  }

  async function handleCallNext() {
    setError(""); setSuccess("");
    try {
      const tok = await dispatchApi.callNext(selectedCounter, effectiveTenantId, effectiveBranchId, effectiveServiceId);
      setCurrentToken(tok);
      setSuccess(`Called token ${tok.tokenNumber} to counter #${selectedCounter}.`);
      await loadAll();
    } catch (err) {
      const message = getErrorMessage(err);
      if (/counter.*already occupied|counter already has an active token/i.test(message)) {
        await Promise.all([loadAll(), refreshLiveQueue()]);
      }
      setError(message);
    }
  }

  async function handleResetToday() {
    const selectedResetService = branchServices.find((service) => String(service.id) === resetServiceId);
    const target = selectedResetService ? `${selectedResetService.serviceCode || selectedResetService.serviceName} queue` : "all service queues";
    if (!window.confirm(`Reset today's ${target} and unlock its counters?`)) return;
    setError("");
    setSuccess("");
    try {
      await httpClient.post("/api/admin/queue/reset-today", null, {
        params: { branchId: effectiveBranchId, serviceId: resetServiceId || undefined },
      });
      setSuccess("All active tokens cleared and counters unlocked!");
      await Promise.all([loadAll(), refreshLiveQueue()]);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  async function handleStart() {
    if (!currentToken || currentToken.status !== "CALLED") return;
    setError(""); setSuccess("");
    try {
      const tok = await dispatchApi.startService(currentToken.id, effectiveTenantId);
      setCurrentToken(tok);
      setSuccess(`Service started for ${tok.tokenNumber}.`);
      await Promise.all([loadAll(), refreshLiveQueue()]);
    } catch (err) {
      await refreshLiveQueue();
      setError(getErrorMessage(err));
    }
  }

  async function handleComplete() {
    if (!currentToken) return;
    setError(""); setSuccess("");
    try {
      const result = await v2Api.completeAutoDispatch(currentToken.id, effectiveTenantId);
      const tok = result.completedToken;
      setCompletedTokenForUndo(tok);
      setCurrentToken(null);
      setUndoSecondsLeft(30);
      const dispatchSeconds = Number(result.buffer?.remainingDispatchSeconds || 15);
      setNextCallCountdownTotal(dispatchSeconds);
      setNextCallCountdown(dispatchSeconds);
      setSuccess(`Token ${tok.tokenNumber} completed! Auto-calling next visitor in ${dispatchSeconds} seconds...`);
      await Promise.all([loadAll(), refreshLiveQueue()]);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleHoldNext() {
    setError(""); setSuccess("");
    try {
      const result = await v2Api.holdNext(selectedCounter, effectiveBranchId, 60, effectiveTenantId);
      const holdSeconds = Number(result.remainingHoldSeconds || 60);
      setNextCallCountdownTotal(holdSeconds);
      setNextCallCountdown(holdSeconds);
      setSuccess("Auto-dispatch paused for 60 seconds so you can reset your desk.");
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleUndoComplete() {
    if (!completedTokenForUndo) return;
    await runTokenAction(
      () => v2Api.undoComplete(completedTokenForUndo.id, tenantId),
      (token) => {
        setCurrentToken(token);
        setCompletedTokenForUndo(null);
        setUndoSecondsLeft(0);
        setNextCallCountdown(0);
        setSuccess(`Undo successful — Token ${token.tokenNumber} restored to SERVING.`);
      }
    );
  }

  async function runTokenAction(action, onSuccess) {
    setError(""); setSuccess("");
    try {
      const token = await action();
      onSuccess(token);
      await Promise.all([loadAll(), refreshLiveQueue()]);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleNoShow() {
    if (!currentToken) return;
    await runTokenAction(
      () => v2Api.noShowGrace(currentToken.id, tenantId),
      (token) => {
        setCurrentToken(null);
        setSuccess(`Token ${token.tokenNumber} moved to 15-minute Recovery Grace window.`);
      }
    );
  }

  async function handleDeferNotArrived() {
    if (!currentToken) return;
    const tokenNumber = currentToken.tokenNumber;
    setError("");
    setSuccess("");
    try {
      await v2Api.deferNotArrived(currentToken.id, tenantId);
      setCurrentToken(null);
      setSuccess(`Token ${tokenNumber} pushed back to waiting queue and ETAs recalculated.`);
      await Promise.all([loadAll(), refreshLiveQueue()]);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  async function handleEscalate() {
    if (!currentToken) return;
    await runTokenAction(
      () => v2Api.escalate(currentToken.id, emergencyReason, tenantId),
      (token) => {
        setCurrentToken(token);
        setSuccess(`EMERGENCY SOS triggered for ${token.tokenNumber} — elevated to head of queue.`);
      }
    );
  }

  async function handleVerifyPriority(verified) {
    if (!currentToken) return;
    await runTokenAction(
      () => v2Api.verifyPriority(currentToken.id, verified, priorityTier, tenantId),
      (token) => {
        setCurrentToken(token);
        setSuccess(verified ? `Priority verified as ${token.priorityTier}.` : "Unverified priority downgraded to REGULAR.");
      }
    );
  }

  async function handleTransfer() {
    if (!currentToken || !transferServiceId) return;
    await runTokenAction(
      () => v2Api.transfer(currentToken.id, transferServiceId, tenantId),
      (token) => {
        setCurrentToken(null);
        const targetService = services.find((service) => String(service.id) === String(transferServiceId));
        setSuccess(`Token ${token.tokenNumber} transferred to ${targetService?.serviceName || `service #${transferServiceId}`}.`);
      }
    );
  }

  async function handleCounterBreak() {
    if (!selectedCounterData) return;
    const nextStatus = selectedCounterData.status === "OPEN"
      ? "DRAINING"
      : selectedCounterData.status === "DRAINING" ? "PAUSED" : "OPEN";
    setError(""); setSuccess("");
    try {
      const updated = await v2Api.changeCounterBreak(selectedCounter, nextStatus, tenantId);
      setCounters((current) => current.map((counter) => counter.id === updated.id ? updated : counter));
      setSuccess(nextStatus === "DRAINING"
        ? "Break requested — Counter set to DRAINING and will pause after finishing current visitor."
        : `Counter moved to ${updated.status}.`);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  const calledCount = Number(shiftAnalytics?.calledCount ?? stats.called ?? 0);
  const completedCount = Number(shiftAnalytics?.completedCount ?? stats.completed ?? 0);
  const totalShiftTokens = Number(shiftAnalytics?.totalIssuedCount ?? stats.totalTokens ?? 0);
  const waitingCount = Number(shiftAnalytics?.activeWaitingCount
    ?? (Number(stats.ready || 0) + Number(stats.booked || 0)));
  const selectedServiceData = branchServices.find((service) => String(service.id) === String(selectedService));
  const comparisonMax = Math.max(1, completedCount, waitingCount);
  const averageServiceTime = shiftAnalytics?.averageServiceTimeMins
    ?? stats.avgServiceTimeMins ?? stats.avgServiceTime ?? stats.avgServiceMinutes ?? selectedServiceData?.avgServiceMins ?? 0;
  const dailyTrend = shiftAnalytics?.dailyTrend || [];

  return (
    <div className="container staff-console-page">
      <div className="page-header">
        <div>
          <span className="badge badge-blue">STAFF DISPATCH</span>
          <h1 className="page-title">Staff Console</h1>
          <p className="page-subtitle">Call next visitor and manage the counter service lifecycle. Walk-ins are issued from the dedicated kiosk.</p>
        </div>
        <div className="reset-queue-toolbar">
          <label className="sr-only" htmlFor="staffResetService">Service to reset</label>
          <select
            id="staffResetService"
            className="form-control"
            value={resetServiceId}
            onChange={(event) => setResetServiceId(event.target.value)}
          >
            <option value="">Reset Scope: All Services (Entire Branch)</option>
            {branchServices.map((service) => (
              <option key={service.id} value={service.id}>
                Service: {service.serviceName} ({service.serviceCode})
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-outline" onClick={handleResetToday}>
            Reset Selected Queue
          </button>
        </div>
      </div>


      <section className="card staff-shift-analytics" aria-label="Shift overview">
        <div className="card-header">
          <div><h2 className="card-title">Shift Overview</h2><p className="muted-text">Branch throughput and historical shift activity</p></div>
          <div className="btn-row" role="group" aria-label="Shift overview period">
            {[
              ["TODAY", "Today"],
              ["YESTERDAY", "Yesterday"],
              ["LAST_7_DAYS", "Last 7 Days"],
            ].map(([period, label]) => (
              <button
                type="button"
                key={period}
                className={`btn btn-sm ${shiftPeriod === period ? "btn-primary" : "btn-outline"}`}
                aria-pressed={shiftPeriod === period}
                onClick={() => setShiftPeriod(period)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <span className="badge badge-green">{totalShiftTokens} tokens in selected period</span>
        {shiftAnalyticsError && <div className="alert alert-error">{shiftAnalyticsError}</div>}
        <div className="shift-rings">
          <ShiftRing label="Tokens Called" value={calledCount} max={Math.max(1, totalShiftTokens)} />
          <ShiftRing label="Completed" value={completedCount} max={Math.max(1, totalShiftTokens)} />
          <ShiftRing label="Ready + Booked" value={waitingCount} max={Math.max(1, totalShiftTokens)} />
          <ShiftRing label="Avg Service Time" value={averageServiceTime} max={60} suffix="m" />
        </div>
        <div className="shift-comparison" aria-label="Completed versus waiting">
          <div><span>Completed</span><div className="shift-bar-track"><span className="shift-bar-completed" style={{ width: `${completedCount * 100 / comparisonMax}%` }} /></div><strong>{completedCount}</strong></div>
          <div><span>Ready + Booked</span><div className="shift-bar-track"><span className="shift-bar-waiting" style={{ width: `${waitingCount * 100 / comparisonMax}%` }} /></div><strong>{waitingCount}</strong></div>
        </div>
        <h3 className="card-title">Historical Log · Last 7 Days</h3>
        {dailyTrend.length ? (
          <div className="historical-log-wrapper">
            <table className="historical-log-table">
              <thead>
                <tr><th>Date</th><th>Tokens Called</th><th>Completed</th><th>Avg Service Time</th></tr>
              </thead>
              <tbody>
                {dailyTrend.map((day) => (
                  <tr key={day.date}>
                    <td>{day.date}</td>
                    <td><span className="history-pill">{day.calledCount}</span></td>
                    <td><span className="history-pill">{day.completedCount}</span></td>
                    <td>{Number(day.avgServiceTimeMins || 0).toFixed(1)} min</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="muted-text">No historical activity recorded in the last seven days.</p>}
      </section>

      <section className="card staff-roam-status">
          <div className="card-header">
            <h2 className="card-title">Live Waiting Queue Explorer</h2>
            <span className="muted-text">{queueTokensToday.length} active tokens today</span>
          </div>
          <div className="queue-explorer-tools">
            <div className="queue-explorer-filters" role="group" aria-label="Waiting queue filters">
              {[
                ["ALL", "All Waiting"],
                ["ONSITE", "On-Site Ready"],
                ["ROAMING", "Roaming Away"],
                ["PRIORITY", "Priority / Assisted"],
              ].map(([filter, label]) => (
                <button
                  type="button"
                  key={filter}
                  className={`btn btn-sm ${queueFilter === filter ? "btn-primary" : "btn-outline"}`}
                  onClick={() => setQueueFilter(filter)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="queue-explorer-search">
              <label className="sr-only" htmlFor="queueExplorerService">By Service</label>
              <select id="queueExplorerService" className="form-control" value={queueServiceFilter} onChange={(event) => setQueueServiceFilter(event.target.value)}>
                <option value="">By Service · All</option>
                {branchServices.map((service) => <option key={service.id} value={service.id}>{service.serviceName}</option>)}
              </select>
              <label className="sr-only" htmlFor="queueExplorerSearch">Search by token or visitor</label>
              <div className="queue-explorer-search-input">
                <Search size={16} />
                <input id="queueExplorerSearch" className="form-control" value={queueSearch} onChange={(event) => setQueueSearch(event.target.value)} placeholder="Search token or visitor" />
              </div>
            </div>
          </div>
          {visibleWaitingTokens.length === 0 ? <p className="muted-text">No active tokens match these filters.</p> : (
            <div className="queue-explorer-list">
              {visibleWaitingTokens.map((token) => {
                const service = services.find((item) => String(item.id) === String(token.serviceId));
                const awaitingArrival = token.status === "BOOKED";
                const isRoaming = Boolean(token.isRoamLocked && token.roamUntil && new Date(token.roamUntil).getTime() > Date.now());
                const remainingMinutes = isRoaming
                  ? Math.max(0, Math.ceil((new Date(token.roamUntil).getTime() - Date.now()) / 60000))
                  : 0;
                const channel = ["WALK_IN", "OFFLINE_SYNC"].includes(String(token.source).toUpperCase()) ? "WALK-IN" : "ONLINE";
                return (
                  <article className="queue-explorer-row" key={token.id}>
                    <div className="queue-explorer-token">
                      <strong>{token.tokenNumber}</strong>
                      <span>{token.visitorNameMasked || "Visitor"}</span>
                    </div>
                    <span className="queue-explorer-service">{service?.serviceCode || service?.serviceName || "Service"}</span>
                    <span className={`badge ${channel === "ONLINE" ? "badge-indigo" : "badge-blue"}`}>{channel}</span>
                    <span className={`badge ${isRoaming ? "badge-amber" : "badge-green"}`}>
                      {awaitingArrival ? "AWAITING ARRIVAL" : token.status === "HOLD_DOCS" ? "DOCS REQUIRED" : isRoaming ? `ROAMING (${remainingMinutes}m)` : "ON_SITE"}
                    </span>
                    <span className="queue-explorer-wait">
                      {awaitingArrival ? "Lobby QR pending" : token.status === "HOLD_DOCS" ? "Clear documents" : `~${waitAheadMinutes(token)} mins ahead`}
                    </span>
                  </article>
                );
              })}
            </div>
          )}
      </section>

      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="grid-2">
        <div className="card">
          <div className="card-header"><h2 className="card-title"><PhoneCall size={18} /> Counter Operations</h2></div>
          {selectedCounterData && (
            <div className="staff-counter-status">
              <span>{selectedCounterData.counterLabel}</span>
              <StatusBadge status={selectedCounterData.status} />
            </div>
          )}
          {branches.length > 0 && (
            <div className="form-group">
              <label htmlFor="staff-active-branch">Active Branch</label>
              <select
                id="staff-active-branch"
                className="form-control"
                value={activeBranchId}
                onChange={handleBranchChange}
              >
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name} (#{branch.id})
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="grid-2">
            <div className="form-group">
              <label>Counter</label>
              <select className="form-control" value={selectedCounter} onChange={handleCounterChange}>
                {counters.map((c) => <option key={c.id} value={c.id}>{c.counterLabel} ({c.status})</option>)}
              </select>
            </div>
            <div className="form-group">
              <label>Service</label>
              <select
                className="form-control"
                value={selectedService || selectedCounterData?.serviceId || ""}
                disabled={Boolean(currentToken)}
                onChange={(event) => {
                  serviceManuallySelected.current = true;
                  setSelectedService(event.target.value);
                }}
              >
                {branchServices.map((service) => {
                  const readyCountForService = readyVisitors.filter(
                    (token) => String(token.serviceId) === String(service.id)
                  ).length;
                  return (
                    <option key={service.id} value={service.id}>
                      {service.serviceName} ({service.serviceCode}) — {readyCountForService} ready
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div className="btn-row" style={{ flexDirection: "column", alignItems: "stretch" }}>
            <button type="button" className="btn btn-success btn-lg" onClick={handleOpenShift} disabled={!selectedCounter || !effectiveServiceId}>
              <PhoneCall size={16} /> Open Shift / Call First
            </button>
            <button type="button" className="btn btn-primary btn-lg" onClick={handleCallNext} disabled={!selectedCounter || !effectiveServiceId}>
              <PhoneCall size={16} /> Call Next Token
            </button>
            <button type="button" className="btn btn-indigo btn-lg" onClick={handleStart} disabled={!currentToken || currentToken.status !== "CALLED"}>
              <Play size={16} /> Start Service
            </button>
            <button type="button" className="btn btn-success btn-lg" onClick={handleComplete} disabled={!currentToken || currentToken.status !== "IN_SERVICE"}>
              <CheckCircle2 size={16} /> Complete Service
            </button>
            <button type="button" className="btn btn-outline" onClick={handleHoldNext} disabled={!selectedCounter}>
              <Clock size={16} /> Hold Next (1m)
            </button>
            <button type="button" className="btn btn-outline" onClick={handleUndoComplete} disabled={!completedTokenForUndo || undoSecondsLeft <= 0}>
              Undo Complete ({undoSecondsLeft}s)
            </button>
            <button type="button" className="btn btn-outline" onClick={handleNoShow} disabled={!currentToken || !["CALLED", "IN_SERVICE"].includes(currentToken.status)}>
              No-Show Grace
            </button>
            <button
              type="button"
              className="btn btn-coral btn-lg"
              onClick={handleDeferNotArrived}
              disabled={!currentToken || !["CALLED", "IN_SERVICE", "SERVING"].includes(currentToken.status)}
            >
              Not Arrived — Push Back to Queue
            </button>
            <div className="grid-2">
              <select className="form-control" value={emergencyReason} onChange={(event) => setEmergencyReason(event.target.value)} aria-label="Emergency escalation reason">
                <option>Medical emergency</option>
                <option>Safety concern</option>
                <option>Other urgent need</option>
              </select>
              <button type="button" className="btn btn-coral" onClick={handleEscalate} disabled={!currentToken}>
                <ShieldAlert size={16} /> SOS Escalate
              </button>
            </div>
            <div className="grid-2">
              <select className="form-control" value={priorityTier} onChange={(event) => setPriorityTier(event.target.value)} aria-label="Priority tier">
                <option value="SENIOR_CITIZEN">Senior citizen</option>
                <option value="PREGNANT">Pregnant</option>
                <option value="PWD_DISABLED">Disability</option>
                <option value="VIP">VIP</option>
              </select>
              <div className="btn-row">
                <button type="button" className="btn btn-outline" onClick={() => handleVerifyPriority(true)} disabled={!currentToken}>Verify Priority</button>
                <button type="button" className="btn btn-outline" onClick={() => handleVerifyPriority(false)} disabled={!currentToken}>Downgrade</button>
              </div>
            </div>
            <div className="grid-2">
              <select className="form-control" value={transferServiceId} onChange={(event) => setTransferServiceId(event.target.value)} aria-label="Transfer to service">
                <option value="">Transfer to service…</option>
                {branchServices.filter((service) => String(service.id) !== String(currentToken?.serviceId)).map((service) => (
                  <option key={service.id} value={service.id}>{service.serviceName}</option>
                ))}
              </select>
              <button type="button" className="btn btn-outline" onClick={handleTransfer} disabled={!currentToken || !transferServiceId}>Transfer Service</button>
            </div>
            <button type="button" className="btn btn-outline" onClick={handleCounterBreak} disabled={!selectedCounterData}>
              Counter break: {selectedCounterData?.status === "OPEN" ? "Start DRAINING" : selectedCounterData?.status === "DRAINING" ? "Pause after current service" : "Reopen"}
            </button>
            {nextCallCountdown > 0 && (
              <div className="dispatch-countdown" role="status">
                <span
                  role="timer"
                  aria-label={`Next automatic call in ${nextCallCountdown} seconds`}
                >
                  <svg className="dispatch-countdown-ring" viewBox="0 0 56 56" role="img" aria-label={`${nextCallCountdown} seconds remaining`}>
                    <circle className="dispatch-ring-track" cx="28" cy="28" r="23" />
                    <circle
                      className="dispatch-ring-progress"
                      cx="28"
                      cy="28"
                      r="23"
                      strokeDasharray={2 * Math.PI * 23}
                      strokeDashoffset={2 * Math.PI * 23 * (1 - Math.max(0, nextCallCountdown) / Math.max(1, nextCallCountdownTotal))}
                    />
                    <text className="dispatch-ring-text" x="28" y="33" textAnchor="middle">{nextCallCountdown}</text>
                  </svg>
                </span>
                <strong>Next automatic call</strong>
              </div>
            )}
          </div>

        </div>

        <div className="card">
          <div className="card-header"><h2 className="card-title">Currently Active Token</h2></div>
          {!currentToken ? (
            <div className="empty-state">
              <div className="empty-state-icon"><PhoneCall size={42} /></div>
              <p className="muted-text" style={{ margin: 0 }}>Click "Call Next Token" to serve the next waiting visitor.</p>
            </div>
          ) : (
            <div>
              <div className="ticket-box">
                <div className="muted-text">NOW SERVING</div>
                <div className="ticket-box-number">{currentToken.tokenNumber}</div>
                <StatusBadge status={currentToken.status} />
              </div>
              <div className="detail-row"><span>Token ID</span><strong>#{currentToken.id}</strong></div>
              <div className="detail-row"><span>Counter ID</span><strong>{currentToken.counterId ?? "—"}</strong></div>
              <div className="detail-row"><span>Priority</span><StatusBadge status={currentToken.priorityTier} /></div>
              <div className="detail-row"><span>Source</span><StatusBadge status={currentToken.source} /></div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
