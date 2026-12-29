import { useCallback, useEffect, useRef, useState } from "react";
import { Client } from "@stomp/stompjs";
import SockJS from "sockjs-client";
import { queueApi } from "../../features/dev3-queue-tokens/api/queueApi.js";

const EMPTY_QUEUE = {
  totalTokens: 0,
  booked: 0,
  ready: 0,
  called: 0,
  inService: 0,
  completed: 0,
  tokens: [],
  notifications: [],
};

function websocketUrl() {
  const configured = import.meta.env.VITE_WS_URL;
  return configured || "/ws";
}

export function useQueueSocket(branchId, tenantId, intervalMs = 2500, tokenId) {
  const [data, setData] = useState(EMPTY_QUEUE);
  const [lastUpdated, setLastUpdated] = useState("");
  const [lastEventAt, setLastEventAt] = useState("");
  const [error, setError] = useState("");
  const [connected, setConnected] = useState(false);
  const requestInFlight = useRef(false);

  const refresh = useCallback(async () => {
    if (!branchId || requestInFlight.current) return;
    requestInFlight.current = true;
    try {
      const response = await queueApi.getLiveQueue(branchId, tenantId, tokenId);
      setData(response);
      setLastUpdated(new Date().toLocaleTimeString());
      setError("");
    } catch (requestError) {
      setError(requestError?.message || "Failed to fetch live queue.");
    } finally {
      requestInFlight.current = false;
    }
  }, [branchId, tenantId, tokenId]);

  useEffect(() => {
    if (!branchId || !tenantId) return undefined;
    let active = true;
    const client = new Client({
      webSocketFactory: () => new SockJS(websocketUrl()),
      reconnectDelay: 5000,
      heartbeatIncoming: 10000,
      heartbeatOutgoing: 10000,
      onConnect: () => {
        if (!active) return;
        setConnected(true);
        client.subscribe(`/topic/tenant/${tenantId}/branch/${branchId}`, () => {
          setLastEventAt(new Date().toISOString());
          refresh();
        });
        refresh();
      },
      onDisconnect: () => setConnected(false),
      onWebSocketClose: () => setConnected(false),
      onStompError: () => {
        setConnected(false);
        setError("Live updates disconnected; switching to periodic refresh.");
      },
    });

    refresh();
    client.activate();
    return () => {
      active = false;
      setConnected(false);
      client.deactivate();
    };
  }, [branchId, tenantId, refresh]);

  useEffect(() => {
    if (!branchId || !tenantId) return undefined;
    const timer = window.setInterval(refresh, intervalMs);
    return () => window.clearInterval(timer);
  }, [branchId, tenantId, intervalMs, refresh]);

  return { data, lastUpdated, lastEventAt, error, refresh, connected };
}
