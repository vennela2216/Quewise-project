export const TOAST_EVENT = "queuewise:toast";

export function notifyToast(message, type = "success") {
  if (!message || typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(TOAST_EVENT, {
    detail: { message: String(message), type },
  }));
}
