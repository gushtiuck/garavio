import "dotenv/config";
import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DELETE, POST } from "@/app/api/logotipo/route";
import { GET } from "@/app/api/logotipo/[id]/route";
import { documentLogo, logoUrlForWorkshop } from "@/lib/branding";
import { prisma } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";

const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session-context", () => ({
  getSessionContext: async () => session.current,
}));
vi.mock("@/lib/audit", () => ({ writeAuditLog: vi.fn() }));

const tenantId = randomUUID();
const workshops = [randomUUID(), randomUUID()];
let filesDir = "";

function signIn(permissions: string[]) {
  session.current = {
    tenantId,
    workshopId: workshops[0],
    userId: randomUUID(),
    permissions,
  };
}

async function upload() {
  const png = await sharp({
    create: { width: 60, height: 30, channels: 3, background: "#c00" },
  })
    .png()
    .toBuffer();
  const body = new FormData();
  body.set("logo", new File([new Uint8Array(png)], "logo.png"));
  return POST(
    new Request("http://localhost/api/logotipo", { method: "POST", body }),
  );
}

function show(id: string) {
  return GET(new Request("http://localhost"), {
    params: Promise.resolve({ id }),
  });
}

describe.skipIf(!process.env.DATABASE_URL)("rota do logotipo", () => {
  beforeAll(async () => {
    filesDir = await mkdtemp(path.join(tmpdir(), "logotipo-"));
    vi.stubEnv("FILES_DIR", filesDir);
    await prisma.tenant.create({
      data: { id: tenantId, name: "Teste", slug: `teste-${tenantId}` },
    });
    for (const id of workshops) {
      await prisma.workshop.create({
        data: {
          id,
          tenantId,
          name: "Oficina",
          schemaName: `ws_${id.replaceAll("-", "")}`,
        },
      });
    }
  });

  afterAll(async () => {
    await prisma.workshop.deleteMany({ where: { tenantId } });
    await prisma.tenant.deleteMany({ where: { id: tenantId } });
    await prisma.$disconnect();
    await rm(filesDir, { recursive: true, force: true });
    vi.unstubAllEnvs();
  });

  it("só deixa mudar o logotipo a quem pode gerir a oficina", async () => {
    session.current = null;
    expect((await upload()).status).toBe(401);
    expect((await DELETE()).status).toBe(401);
    signIn([]);
    expect((await upload()).status).toBe(403);
    expect((await DELETE()).status).toBe(403);
  });

  it("serve todas as oficinas, substitui o anterior e volta ao da Garavio", async () => {
    signIn([PERMISSIONS.WORKSHOP_WRITE]);
    const first = (await (await upload()).json()) as { id: string };
    for (const id of workshops) {
      expect(await logoUrlForWorkshop(id)).toBe(`/api/logotipo/${first.id}`);
    }

    const second = (await (await upload()).json()) as { id: string };
    expect(await documentLogo(tenantId)).toBeInstanceOf(Buffer);
    session.current = null;
    expect((await show(second.id)).headers.get("Content-Type")).toBe(
      "image/png",
    );
    expect((await show(first.id)).status).toBe(404);
    expect(await readdir(path.join(filesDir, "branding", tenantId))).toEqual([
      `${second.id}.png`,
    ]);

    signIn([PERMISSIONS.WORKSHOP_WRITE]);
    expect((await DELETE()).status).toBe(200);
    expect(await logoUrlForWorkshop(workshops[1])).toBeNull();
    expect(await documentLogo(tenantId)).toBeNull();
    expect((await show(second.id)).status).toBe(404);
    expect((await show("../../etc")).status).toBe(404);
  });
});
