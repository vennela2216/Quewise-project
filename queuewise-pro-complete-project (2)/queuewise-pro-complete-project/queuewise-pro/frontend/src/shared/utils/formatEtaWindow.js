function formatTime(date) {
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export default function formatEtaWindow(startMinutes, endMinutes) {
  const start = new Date();
  const end = new Date(start);
  start.setMinutes(start.getMinutes() + Number(startMinutes || 0));
  end.setMinutes(end.getMinutes() + Number(endMinutes || 0));
  return `${formatTime(start)} – ${formatTime(end)}`;
}
