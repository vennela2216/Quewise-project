export default function StatusBadge({ status }) {
  const value = String(status || "UNKNOWN").toUpperCase();
  let cls = "badge badge-slate";

  if (["READY", "OPEN", "COMPLETED", "VERIFIED", "ACTIVE"].includes(value)) {
    cls = "badge badge-green";
  } else if (["BOOKED", "PAUSED", "DRAINING", "PENDING", "NO_SHOW_GRACE"].includes(value)) {
    cls = "badge badge-amber";
  } else if (["CALLED", "ONLINE", "APPOINTMENT", "WALK_IN"].includes(value)) {
    cls = "badge badge-blue";
  } else if (["IN_SERVICE", "SENIOR_CITIZEN", "PREGNANT", "VIP"].includes(value)) {
    cls = "badge badge-purple";
  } else if (["CANCELLED", "NO_SHOW", "CLOSED", "EMERGENCY", "HOLD_DOCS"].includes(value)) {
    cls = "badge badge-red";
  }

  return <span className={cls}>{value.replace(/_/g, " ")}</span>;
}
