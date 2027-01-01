import { describe, expect, it } from "vitest";
import { PERMISSIONS, ROLE_PERMISSIONS } from "@/lib/permissions";
import { resolveSettingsTab, visibleSettingsTabs } from "@/lib/settings-tabs";

describe("separadores das definições", () => {
  it("dá um separador a cada tópico", () => {
    const ids = visibleSettingsTabs(ROLE_PERMISSIONS.ADMINISTRADOR!).map(
      (tab) => tab.id,
    );
    expect(ids).toEqual([
      "oficina",
      "capacidade",
      "feriados",
      "interconexao",
      "tv",
      "api",
      "erros",
    ]);
  });

  it("não abre separadores sem permissão nem desconhecidos", () => {
    const readOnly = [PERMISSIONS.SETTINGS_READ];
    expect(visibleSettingsTabs(readOnly).map((tab) => tab.id)).toEqual([
      "oficina",
      "feriados",
    ]);
    expect(resolveSettingsTab("interconexao", readOnly)).toBe("oficina");
    expect(resolveSettingsTab("whatsapp", readOnly)).toBe("oficina");
    expect(resolveSettingsTab("xpto", readOnly)).toBe("oficina");
    expect(resolveSettingsTab(undefined, readOnly)).toBe("oficina");
    expect(resolveSettingsTab("feriados", readOnly)).toBe("feriados");
  });
});
