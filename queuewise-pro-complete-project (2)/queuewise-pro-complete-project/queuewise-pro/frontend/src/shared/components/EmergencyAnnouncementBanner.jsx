import { useEffect, useState } from "react";
import { announcementApi } from "../api/announcementApi.js";
import { getErrorMessage } from "../api/httpClient.js";

export default function EmergencyAnnouncementBanner({ orgCode, dark = false }) {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!orgCode) {
      setMessage("");
      setError("");
      return undefined;
    }

    let active = true;
    async function refreshAnnouncement() {
      try {
        const response = await announcementApi.get(orgCode);
        if (active) {
          setMessage(response.message || "");
          setError("");
        }
      } catch (requestError) {
        if (active) setError(getErrorMessage(requestError));
      }
    }

    refreshAnnouncement();
    const timer = window.setInterval(refreshAnnouncement, 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [orgCode]);

  if (!message) {
    return error
      ? <div className="alert alert-error" role="alert">Announcement status unavailable: {error}</div>
      : null;
  }
  return (
    <>
      {error && <div className="alert alert-error" role="alert">Announcement status may be stale: {error}</div>}
      <div
        className="emergency-lobby-announcement"
        role="status"
        aria-live="polite"
        style={dark ? { background: "rgba(251, 191, 36, .18)", borderColor: "rgba(251, 191, 36, .55)", color: "#fef3c7" } : undefined}
      >
        <strong>Venue announcement</strong>
        <span>{message}</span>
      </div>
    </>
  );
}
