import { useEffect, useRef, useState } from 'react';
import type { ConnectionStatus, SyncEvent } from '@gyan/shared';
import { getOfflineDrafts } from './api';

export function useRealtimeSync(onEvent: (event: SyncEvent) => void) {
  const [status, setStatus] = useState<ConnectionStatus>('reconnecting');
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let closed = false;

    const connect = () => {
      if (closed) return;
      const drafts = getOfflineDrafts();
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${proto}//${window.location.host}/api/realtime/ws`;

      try {
        ws = new WebSocket(wsUrl);
        ws.onopen = () => {
          setStatus(drafts.length > 0 ? 'draft' : 'connected');
          setLastSync(new Date());
        };
        ws.onmessage = (msg) => {
          try {
            const ev = JSON.parse(msg.data) as SyncEvent;
            setLastSync(new Date());
            setStatus(getOfflineDrafts().length > 0 ? 'draft' : 'connected');
            if (ev.type !== 'ping') {
              onEventRef.current(ev);
            }
          } catch {
            // ignore
          }
        };
        ws.onclose = () => {
          if (closed) return;
          setStatus(getOfflineDrafts().length > 0 ? 'draft' : 'reconnecting');
          reconnectTimer = setTimeout(connect, 3000);
        };
        ws.onerror = () => {
          setStatus(getOfflineDrafts().length > 0 ? 'draft' : 'offline');
          ws?.close();
        };
      } catch {
        setStatus(getOfflineDrafts().length > 0 ? 'draft' : 'offline');
        reconnectTimer = setTimeout(connect, 4000);
      }
    };

    connect();
    const healthPoll = setInterval(async () => {
      try {
        const res = await fetch('/api/health');
        if (res.ok) {
          setLastSync(new Date());
          setStatus(getOfflineDrafts().length > 0 ? 'draft' : 'connected');
        } else {
          setStatus(getOfflineDrafts().length > 0 ? 'draft' : 'offline');
        }
      } catch {
        setStatus(getOfflineDrafts().length > 0 ? 'draft' : 'offline');
      }
    }, 15000);

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      clearInterval(healthPoll);
      ws?.close();
    };
  }, []);

  return { status, lastSync };
}
