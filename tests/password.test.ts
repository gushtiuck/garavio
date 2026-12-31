import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/password";

describe("palavra-passe", () => {
  it("confirma um hash Argon2id válido e rejeita o valor errado", async () => {
    const hash = await hashPassword("palavra-passe-segura");
    expect(hash.startsWith("$argon2id$")).toBe(true);
    await expect(verifyPassword(hash, "palavra-passe-segura")).resolves.toBe(
      true,
    );
    await expect(verifyPassword(hash, "outra")).resolves.toBe(false);
  });
});
