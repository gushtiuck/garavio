"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const FALLBACK_POLL_MS = 15000;

export type RefreshSchedule = {
  connected: boolean;
  nextRefreshAt: number;
  intervalMs: number;
};

/**
 * Atualiza a página por WebSocket e, por segurança, também de forma periódica.
 * `onSchedule` tem de ser estável (por exemplo, um setter de estado).
 */
export function RealtimeRefresh({
  workshopId,
  connectedPollMs = FALLBACK_POLL_MS,
  onSchedule,
}: {
  workshopId: string;
  connectedPollMs?: number;
  onSchedule?: (schedule: RefreshSchedule) => void;
}) {
  const router = useRouter();

  useEffect(() => {
    let closed = false;
    let connected = false;
    let socket: WebSocket | null = null;
    let pollTimer: number | null = null;
    let retryTimer: number | null = null;

    const schedulePoll = () => {
      if (closed) {
        return;
      }
      if (pollTimer !== null) {
        window.clearTimeout(pollTimer);
      }
      const intervalMs = connected ? connectedPollMs : FALLBACK_POLL_MS;
      pollTimer = window.setTimeout(refresh, intervalMs);
      onSchedule?.({ connected, intervalMs, nextRefreshAt: Date.now() + intervalMs });
    };

    const refresh = () => {
      if (!closed) {
        router.refresh();
        schedulePoll();
      }
    };

    const connect = () => {
      if (closed) {
        return;
      }
      const protocol = window.location.protocol === "https:" ? "wss" : "ws";
      socket = new WebSocket(`${protocol}://${window.location.host}/ws`);

      socket.addEventListener("open", () => {
        socket?.send(JSON.stringify({ type: "subscribe", workshopId }));
      });

      socket.addEventListener("message", (event) => {
        try {
          const payload = JSON.parse(String(event.data)) as {
            type?: string;
            workshopId?: string;
          };
          // Só conta como ligado depois de o servidor aceitar a sessão.
          if (payload.type === "ready" && !connected) {
            connected = true;
            schedulePoll();
          }
          if (payload.type === "board.changed" && payload.workshopId === workshopId) {
            refresh();
          }
        } catch {
          refresh();
        }
      });

      socket.addEventListener("close", () => {
        if (closed) {
          return;
        }
        // Só na transição: as novas tentativas não podem adiar a atualização periódica.
        if (connected) {
          connected = false;
          schedulePoll();
        }
        retryTimer = window.setTimeout(connect, 4000);
      });

      socket.addEventListener("error", () => {
        socket?.close();
      });
    };

    connect();
    schedulePoll();

    return () => {
      closed = true;
      socket?.close();
      if (pollTimer !== null) {
        window.clearTimeout(pollTimer);
      }
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
      }
    };
  }, [router, workshopId, connectedPollMs, onSchedule]);

  return null;
}
