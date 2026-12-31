export type RealtimeEvent = {
  type: "board.changed";
  workshopId: string;
  at: string;
};

type Listener = (event: RealtimeEvent) => void;

const globalForRealtime = globalThis as unknown as {
  realtimeListeners?: Set<Listener>;
};

function listeners() {
  if (!globalForRealtime.realtimeListeners) {
    globalForRealtime.realtimeListeners = new Set();
  }
  return globalForRealtime.realtimeListeners;
}

export function subscribeRealtime(listener: Listener) {
  listeners().add(listener);
  return () => {
    listeners().delete(listener);
  };
}

export function publishWorkshopChange(workshopId: string) {
  const event: RealtimeEvent = {
    type: "board.changed",
    workshopId,
    at: new Date().toISOString(),
  };
  for (const listener of listeners()) {
    listener(event);
  }
}
