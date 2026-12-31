import { encode } from "next-auth/jwt";
import { describe, expect, it } from "vitest";
import { readSessionUserId } from "../src/lib/realtime-server";

const secret = "segredo-apenas-para-testes";

async function requestWith(cookieName: string) {
  const token = await encode({ token: { sub: "utilizador-1" }, secret, salt: cookieName });
  return { headers: { cookie: `outro=1; ${cookieName}=${token}` } };
}

describe("sessão na ligação em tempo real", () => {
  it("aceita o cookie de sessão em HTTP e em HTTPS", async () => {
    for (const name of ["authjs.session-token", "__Secure-authjs.session-token"]) {
      expect(await readSessionUserId(await requestWith(name), secret)).toBe("utilizador-1");
    }
  });

  it("recusa pedidos sem sessão ou assinados com outro segredo", async () => {
    expect(await readSessionUserId({ headers: {} }, secret)).toBeNull();
    expect(
      await readSessionUserId(await requestWith("authjs.session-token"), "outro-segredo"),
    ).toBeNull();
  });
});
