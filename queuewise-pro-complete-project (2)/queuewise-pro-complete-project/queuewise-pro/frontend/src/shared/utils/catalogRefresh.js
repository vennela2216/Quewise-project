const EVENT_NAME = "queuewise:catalog-refresh";
const CHANNEL_NAME = "queuewise-catalog-refresh";
const senderId = `${Date.now()}-${Math.random()}`;
const channel = typeof BroadcastChannel === "undefined"
  ? null
  : new BroadcastChannel(CHANNEL_NAME);

export function publishCatalogRefresh(catalog) {
  const message = { catalog, senderId };
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: message }));
  channel?.postMessage(message);
}

export function subscribeCatalogRefresh(listener) {
  const onWindowMessage = (event) => {
    if (event.detail?.senderId !== senderId) listener(event.detail?.catalog);
  };
  const onChannelMessage = (event) => listener(event.data?.catalog);
  window.addEventListener(EVENT_NAME, onWindowMessage);
  channel?.addEventListener("message", onChannelMessage);
  return () => {
    window.removeEventListener(EVENT_NAME, onWindowMessage);
    channel?.removeEventListener("message", onChannelMessage);
  };
}
