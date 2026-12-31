import { createHash, randomBytes } from "node:crypto";

export function createDeviceToken() {
  return randomBytes(24).toString("base64url");
}

export function hashDeviceToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
