import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from "node:crypto";

const VERSION = "v1";

function secretKey() {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret) {
    throw new Error("AUTH_SECRET não está definido.");
  }
  return Buffer.from(hkdfSync("sha256", secret, "", "garavio:secret-box", 32));
}

/** Cifra um segredo para guardar na base de dados. A chave deriva de AUTH_SECRET. */
export function encryptSecret(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [VERSION, iv, cipher.getAuthTag(), data]
    .map((part) =>
      typeof part === "string" ? part : part.toString("base64url"),
    )
    .join(".");
}

/** Devolve null se o valor estiver alterado ou se AUTH_SECRET tiver mudado. */
export function decryptSecret(value: string) {
  const [version, iv, tag, data] = value.split(".");
  if (version !== VERSION || !iv || !tag || !data) {
    return null;
  }
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      secretKey(),
      Buffer.from(iv, "base64url"),
      { authTagLength: 16 },
    );
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(data, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}
