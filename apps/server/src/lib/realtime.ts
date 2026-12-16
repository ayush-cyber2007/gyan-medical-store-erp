import type { SyncEvent } from '@gyan/shared';

type WsLike = {
  readyState: number;
  send: (data: string) => void;
};

type SseListener = (event: SyncEvent) => void;

export class RealtimeHub {
  private wsClients = new Set<WsLike>();
  private sseListeners = new Set<SseListener>();

  addWsClient(client: WsLike): void {
    this.wsClients.add(client);
  }

  removeWsClient(client: WsLike): void {
    this.wsClients.delete(client);
  }

  addSseListener(listener: SseListener): () => void {
    this.sseListeners.add(listener);
    return () => {
      this.sseListeners.delete(listener);
    };
  }

  broadcast(event: Omit<SyncEvent, 'timestamp'>): void {
    const fullEvent: SyncEvent = {
      ...event,
      timestamp: new Date().toISOString(),
    };
    const payload = JSON.stringify(fullEvent);

    for (const client of this.wsClients) {
      if (client.readyState === 1) {
        try {
          client.send(payload);
        } catch {
          this.wsClients.delete(client);
        }
      }
    }

    for (const listener of this.sseListeners) {
      try {
        listener(fullEvent);
      } catch {
        this.sseListeners.delete(listener);
      }
    }
  }

  getConnectedCount(): number {
    return this.wsClients.size + this.sseListeners.size;
  }
}
