import { createServer } from "node:http";
import { parse } from "node:url";
import { loadEnvConfig } from "@next/env";
import next from "next";
import { attachRealtime } from "./src/lib/realtime-server";
import { startCommunicationWorker } from "./src/modules/communications/worker";

loadEnvConfig(process.cwd());

const dev = process.env.NODE_ENV !== "production";
const hostname = "0.0.0.0";
const port = Number.parseInt(process.env.PORT ?? "3000", 10);
const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

async function main() {
  await app.prepare();
  const server = createServer((request, response) => {
    const parsedUrl = parse(request.url ?? "/", true);
    void handle(request, response, parsedUrl);
  });

  attachRealtime(server, (request, socket, head) => {
    void app.getUpgradeHandler()(request, socket, head);
  });

  server.listen(port, hostname, () => {
    startCommunicationWorker();
    console.log(`Garavio Manager em http://localhost:${port}`);
  });
}

void main();
