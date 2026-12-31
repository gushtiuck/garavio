"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function RealtimeRefresh({ workshopId }: { workshopId: string }) {
  const router = useRouter();

  useEffect(() => {
    let closed = false;
    let socket: WebSocket | null = null;
    let pollTimer: number | null = null;
    let retryTimer: number | null = null;

    const refresh = () => {
      if (!closed) {
        router.refresh();
      }
    };

    const startPolling = () => {
      if (pollTimer !== null) {
        return;
      }
      pollTimer = window.setInterval(refresh, 15000);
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
          if (payload.type === "board.changed" && payload.workshopId === workshopId) {
            refresh();
          }
        } catch {
          refresh();
        }
      });

      socket.addEventListener("close", () => {
        startPolling();
        retryTimer = window.setTimeout(connect, 4000);
      });

      socket.addEventListener("error", () => {
        socket?.close();
      });
    };

    connect();
    startPolling();

    return () => {
      closed = true;
      socket?.close();
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
      }
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
      }
    };
  }, [router, workshopId]);

  return null;
}
