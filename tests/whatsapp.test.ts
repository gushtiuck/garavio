import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decryptSecret, encryptSecret } from "@/lib/secret-box";
import {
  whatsappLink,
  whatsappMessageTemplate,
  whatsappNumber,
  whatsappTemplateName,
  whatsappTemplateRequest,
} from "@/lib/whatsapp";
import {
  WhatsappCloudProvider,
  type WhatsappConnection,
} from "@/modules/communications/whatsapp";

const BODY =
  "Olá {cliente}, o veículo {matricula} está pronto. {cliente}, até já.";

const connection: WhatsappConnection = {
  phoneNumberId: "111111",
  businessAccountId: "222222",
  accessToken: "token-de-teste",
  active: true,
};

const payload = {
  channel: "whatsapp" as const,
  recipient: "935 000 000",
  subject: null,
  body: "Olá",
  whatsappTemplate: whatsappMessageTemplate("veiculo_pronto", BODY, {
    cliente: "Ana\nSilva",
    matricula: null,
  }),
};

describe("números do WhatsApp", () => {
  it("acrescenta o indicativo de Portugal só quando falta", () => {
    expect(whatsappNumber("935 000 000")).toBe("351935000000");
    expect(whatsappNumber("351935000000")).toBe("351935000000");
    expect(whatsappNumber("+351 935 000 000")).toBe("351935000000");
    expect(whatsappNumber("0034 600 000 000")).toBe("34600000000");
  });

  it("recusa números que não consegue interpretar", () => {
    for (const value of [null, "", "12345", "835000000", "abc"]) {
      expect(whatsappNumber(value)).toBeNull();
    }
  });

  it("cria a ligação com o texto codificado", () => {
    expect(whatsappLink("935000000", "Olá & até já")).toBe(
      "https://wa.me/351935000000?text=Ol%C3%A1%20%26%20at%C3%A9%20j%C3%A1",
    );
    expect(whatsappLink(null, "Olá")).toBeNull();
  });
});

describe("textos para a Meta", () => {
  it("converte as variáveis e dá um exemplo de cada uma", () => {
    const request = whatsappTemplateRequest("veiculo_pronto", BODY);
    expect(request.components[0].text).toBe(
      "Olá {{cliente}}, o veículo {{matricula}} está pronto. {{cliente}}, até já.",
    );
    expect(
      request.components[0].example?.body_text_named_params.map(
        (item) => item.param_name,
      ),
    ).toEqual(["cliente", "matricula"]);
    expect(request.name).toMatch(/^garavio_veiculo_pronto_[0-9a-f]{8}$/);
  });

  it("muda o nome quando o texto muda", () => {
    expect(whatsappTemplateName("lembrete", "a")).not.toBe(
      whatsappTemplateName("lembrete", "b"),
    );
  });

  it("não envia valores vazios nem quebras de linha", () => {
    expect(payload.whatsappTemplate.parameters).toEqual([
      { name: "cliente", text: "Ana Silva" },
      { name: "matricula", text: "—" },
    ]);
  });
});

describe("segredos cifrados", () => {
  const original = process.env.AUTH_SECRET;
  beforeEach(() => {
    process.env.AUTH_SECRET = "segredo-de-teste";
  });
  afterEach(() => {
    if (original === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = original;
  });

  it("só se leem com a mesma chave e sem alterações", () => {
    const sealed = encryptSecret("EAAB-token");
    expect(sealed).not.toContain("EAAB-token");
    expect(decryptSecret(sealed)).toBe("EAAB-token");
    expect(decryptSecret("lixo")).toBeNull();
    process.env.AUTH_SECRET = "outra-chave";
    expect(decryptSecret(sealed)).toBeNull();
  });
});

describe("envio pela API da Meta", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("envia o texto aprovado com os valores da mensagem", async () => {
    const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
      void url;
      void init;
      return Response.json({ messages: [{ id: "wamid.1" }] });
    });
    vi.stubGlobal("fetch", fetchMock);
    const result = await new WhatsappCloudProvider(connection).send(payload);
    expect(result).toMatchObject({ ok: true, externalId: "wamid.1" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/111111\/messages$/);
    expect(JSON.parse(String(init.body))).toMatchObject({
      to: "351935000000",
      type: "template",
      template: {
        name: payload.whatsappTemplate.name,
        language: { code: "pt_PT" },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", parameter_name: "cliente", text: "Ana Silva" },
              { type: "text", parameter_name: "matricula", text: "—" },
            ],
          },
        ],
      },
    });
  });

  it("explica os erros sem revelar o token", async () => {
    vi.stubGlobal("fetch", async () =>
      Response.json({ error: { code: 132001, message: "x" } }, { status: 404 }),
    );
    const result = await new WhatsappCloudProvider(connection).send(payload);
    expect(result.ok).toBe(false);
    expect(result.unavailable).toBe(false);
    expect(result.error).toMatch(/aprovado pela Meta/);
    expect(result.error).not.toContain("token-de-teste");
  });

  it("não contacta a Meta quando não pode enviar", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const provider = new WhatsappCloudProvider(connection);
    const inactive = new WhatsappCloudProvider({
      ...connection,
      active: false,
    });
    for (const result of [
      await inactive.send(payload),
      await provider.send({ ...payload, recipient: "123" }),
      await provider.send({ ...payload, whatsappTemplate: null }),
    ]) {
      expect(result).toMatchObject({ ok: false, unavailable: true });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
