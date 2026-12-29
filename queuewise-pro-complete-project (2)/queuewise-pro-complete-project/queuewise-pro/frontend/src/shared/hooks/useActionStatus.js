import { useCallback, useEffect, useRef, useState } from "react";
import { notifyToast } from "../utils/toastEvents.js";

const STATUS_DURATION_MS = 7000;

export default function useActionStatus(initialValue = "") {
  const [status, setStatusState] = useState(initialValue);
  const statusRef = useRef(initialValue);
  const timerRef = useRef(null);

  const setStatus = useCallback((nextStatus) => {
    const value = typeof nextStatus === "function"
      ? nextStatus(statusRef.current)
      : nextStatus;
    const message = value == null ? "" : String(value);
    statusRef.current = message;
    setStatusState(message);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    if (!message) return;

    notifyToast(message);
    timerRef.current = window.setTimeout(() => {
      statusRef.current = "";
      setStatusState("");
      timerRef.current = null;
    }, STATUS_DURATION_MS);
  }, []);

  useEffect(() => () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
  }, []);

  return [status, setStatus];
}
