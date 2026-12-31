import { readFileSync } from "node:fs";

function loadEnv(path) {
  const values = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)="?(.*?)"?$/);
    if (match) {
      values[match[1]] = match[2];
    }
  }
  return values;
}

function cookieHeader(response, previous = "") {
  const jar = new Map();
  for (const part of previous.split(";").map((item) => item.trim()).filter(Boolean)) {
    const [name, ...rest] = part.split("=");
    jar.set(name, rest.join("="));
  }
  const setCookie = response.headers.getSetCookie?.() ?? [];
  for (const cookie of setCookie) {
    const [pair] = cookie.split(";");
    const [name, ...rest] = pair.split("=");
    jar.set(name, rest.join("="));
  }
  return Array.from(jar.entries())
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
}

const env = loadEnv(new URL("../.env", import.meta.url));
const base = "http://127.0.0.1:3000";

const csrfResponse = await fetch(`${base}/api/auth/csrf`);
const csrfCookies = cookieHeader(csrfResponse);
const { csrfToken } = await csrfResponse.json();

const loginResponse = await fetch(`${base}/api/auth/callback/credentials`, {
  method: "POST",
  headers: {
    "content-type": "application/x-www-form-urlencoded",
    cookie: csrfCookies,
  },
  body: new URLSearchParams({
    csrfToken,
    email: env.SEED_ADMIN_EMAIL,
    password: env.SEED_ADMIN_PASSWORD,
    callbackUrl: `${base}/painel`,
    json: "true",
  }),
  redirect: "manual",
});

const sessionCookies = cookieHeader(loginResponse, csrfCookies);

console.log(
  JSON.stringify({
    loginStatus: loginResponse.status,
    hasSessionCookie: /session-token=/.test(sessionCookies),
  }),
);

const checks = [
  ["/", ["/painel"]],
  ["/painel", ["Olá", "Administrador"]],
  ["/definicoes", ["Schema isolado"]],
  ["/utilizadores", ["Novo utilizador"]],
  ["/auditoria", ["auth.login"]],
];

for (const [path, expectedTexts] of checks) {
  const response = await fetch(`${base}${path}`, {
    headers: { cookie: sessionCookies },
    redirect: "manual",
  });
  const html = await response.text();
  const ok =
    response.status === 200 &&
    expectedTexts.every((text) => html.includes(text));
  console.log(JSON.stringify({ path, status: response.status, ok }));
}
