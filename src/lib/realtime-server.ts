import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { getToken } from "next-auth/jwt";
import { WebSocketServer, type WebSocket } from "ws";
import { prisma } from "./db";
import { hashDeviceToken } from "./token-hash";
import { subscribeRealtime } from "./realtime";

type ClientState = {
  workshopId: string | null;
};

function readCookie(header: string | undefined, name: string) {
  if (!header) {
    return null;
  }
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return null;
}

/** O cookie de sessão só tem o prefixo `__Secure-` em HTTPS, por isso aceita os dois. */
export async function readSessionUserId(
  request: Pick<IncomingMessage, "headers">,
  secret: string | undefined,
) {
  for (const secureCookie of [true, false]) {
    const token = await getToken({ req: request as never, secret, secureCookie });
    if (token?.sub) {
      return token.sub;
    }
  }
  return null;
}

async function resolveWorkshopId(request: IncomingMessage) {
  const cookieHeader = request.headers.cookie;
  const userId = await readSessionUserId(request, process.env.AUTH_SECRET);

  if (userId) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        memberships: {
          where: { active: true },
          include: { role: true, workshop: true },
        },
      },
    });
    if (!user?.active) {
      return null;
    }
    const admin = user.memberships.find((item) => item.role.code === "ADMINISTRADOR");
    const workshopIds = user.memberships
      .map((item) => item.workshopId)
      .filter((id): id is string => Boolean(id));
    const accessible = admin
      ? await prisma.workshop.findMany({
          where: { tenantId: admin.tenantId, active: true },
          orderBy: { createdAt: "asc" },
        })
      : await prisma.workshop.findMany({
          where: { id: { in: workshopIds }, active: true },
          orderBy: { createdAt: "asc" },
        });
    const selected = readCookie(cookieHeader, "garavio_workshop");
    return accessible.find((item) => item.id === selected)?.id ?? accessible[0]?.id ?? null;
  }

  const tvToken = readCookie(cookieHeader, "garavio_tv");
  if (tvToken) {
    const device = await prisma.tvDevice.findUnique({
      where: { tokenHash: hashDeviceToken(tvToken) },
    });
    if (device?.active) {
      return device.workshopId;
    }
  }
  return null;
}

export function attachRealtime(server: {
  on: (
    event: "upgrade",
    listener: (request: IncomingMessage, socket: Duplex, head: Buffer) => void,
  ) => void;
}, nextUpgrade: (request: IncomingMessage, socket: Duplex, head: Buffer) => void) {
  const wss = new WebSocketServer({ noServer: true });
  const clients = new Map<WebSocket, ClientState>();

  subscribeRealtime((event) => {
    const payload = JSON.stringify(event);
    for (const [client, state] of clients) {
      if (client.readyState === client.OPEN && state.workshopId === event.workshopId) {
        client.send(payload);
      }
    }
  });

  wss.on("connection", async (socket, request) => {
    const workshopId = await resolveWorkshopId(request);
    if (!workshopId) {
      socket.close(4401, "Não autenticado");
      return;
    }
    clients.set(socket, { workshopId });
    socket.send(JSON.stringify({ type: "ready", workshopId }));
    socket.on("close", () => {
      clients.delete(socket);
    });
  });

  server.on("upgrade", (request, socket, head) => {
    const url = request.url ?? "";
    if (url.startsWith("/ws")) {
      wss.handleUpgrade(request, socket, head, (websocket) => {
        wss.emit("connection", websocket, request);
      });
      return;
    }
    nextUpgrade(request, socket, head);
  });
}
