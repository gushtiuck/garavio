import { readFileSync } from "node:fs";

function loadEnv(path) {
  const values = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)="?(.*?)"?$/);
    if (match) values[match[1]] = match[2];
  }
  return values;
}

function cookieHeader(response, previous = "") {
  const jar = new Map();
  for (const part of previous.split(";").map((item) => item.trim()).filter(Boolean)) {
    const [name, ...rest] = part.split("=");
    jar.set(name, rest.join("="));
  }
  for (const cookie of response.headers.getSetCookie?.() ?? []) {
    const [pair] = cookie.split(";");
    const [name, ...rest] = pair.split("=");
    jar.set(name, rest.join("="));
  }
  return Array.from(jar.entries())
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
}

const env = loadEnv(new URL("../.env", import.meta.url));
const csrfResponse = await fetch("http://127.0.0.1:3000/api/auth/csrf");
const csrfCookies = cookieHeader(csrfResponse);
const { csrfToken } = await csrfResponse.json();
const loginResponse = await fetch("http://127.0.0.1:3000/api/auth/callback/credentials", {
  method: "POST",
  headers: {
    "content-type": "application/x-www-form-urlencoded",
    cookie: csrfCookies,
  },
  body: new URLSearchParams({
    csrfToken,
    email: env.SEED_ADMIN_EMAIL,
    password: env.SEED_ADMIN_PASSWORD,
    callbackUrl: "http://localhost:3000/painel",
    json: "true",
  }),
  redirect: "manual",
});
const cookies = cookieHeader(loginResponse, csrfCookies);

const pages = [
  ["/painel", "Clientes"],
  ["/clientes", "Novo cliente"],
  ["/veiculos", "Novo veículo"],
  ["/mecanicos", "Novo mecânico"],
  ["/servicos", "Catálogo de serviços"],
  ["/disponibilidade", "Nova ausência"],
  ["/mais", "Mecânicos"],
];

for (const [path, expected] of pages) {
  const response = await fetch(`http://127.0.0.1:3000${path}`, {
    headers: { cookie: cookies },
  });
  const html = await response.text();
  console.log(
    JSON.stringify({
      path,
      status: response.status,
      ok: response.status === 200 && html.includes(expected),
    }),
  );
}
