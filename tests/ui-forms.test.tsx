// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActionForm, Field } from "@/components/action-form";
import type { ActionResult } from "@/components/action-runner";
import { ComboSelect } from "@/components/combo-field";
import { DataTable } from "@/components/data-table";
import { Toaster } from "@/components/toaster";
import { UserScope } from "@/components/user-scope";
import { clearAllDrafts, draftKey, draftVersion, readDraft, saveDraft } from "@/lib/form-draft";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: vi.fn(), replace: vi.fn() }),
  unstable_rethrow: () => undefined,
}));
vi.mock("next/link", () => ({
  default: ({ href, children, scroll: _scroll, ...rest }: React.ComponentProps<"a"> & { scroll?: boolean }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const scope = { workshopId: "oficina-a", userId: "ana" };

beforeEach(() => {
  // O jsdom pode não abrir janelas modais: basta o atributo para o conteúdo contar.
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
  window.localStorage.clear();
  push.mockReset();
});
afterEach(cleanup);

function pendingAction() {
  let finish: (result: ActionResult) => void = () => undefined;
  const action = vi.fn(
    (_data: FormData) => new Promise<ActionResult>((resolve) => (finish = resolve)),
  );
  return { action, finish: (result: ActionResult) => act(async () => finish(result)) };
}

describe("ActionForm", () => {
  it("só envia uma vez com vários cliques seguidos", async () => {
    const { action, finish } = pendingAction();
    render(<ActionForm action={action} submitLabel="Guardar" />);
    const button = screen.getByRole("button", { name: "Guardar" });
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    await finish({ ok: true });
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("mostra o sucesso num aviso e o erro dentro do formulário, sem apagar o escrito", async () => {
    const action = vi
      .fn()
      .mockResolvedValueOnce({ error: "NIF inválido." })
      .mockResolvedValueOnce({ ok: true });
    render(
      <>
        <ActionForm action={action} submitLabel="Guardar" returnTo="/clientes" doneMessage="Cliente guardado.">
          <Field label="Nome" name="name" />
        </ActionForm>
        <Toaster />
      </>,
    );
    const name = screen.getByLabelText("Nome") as HTMLInputElement;
    fireEvent.change(name, { target: { value: "Ana" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect((await screen.findByRole("alert")).textContent).toContain("NIF inválido.");
    expect(name.value).toBe("Ana");
    expect(push).not.toHaveBeenCalled();

    fireEvent.click(await screen.findByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/clientes"));
    expect(screen.getByText("Cliente guardado.")).toBeTruthy();
  });

  it("numa ação destrutiva pergunta antes e respeita o cancelar", async () => {
    const action = vi.fn().mockResolvedValue({ ok: true });
    render(
      <ActionForm
        action={action}
        submitLabel="Remover"
        confirm={{ title: "Remover este anexo?", confirmLabel: "Sim, remover", danger: true }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Remover" }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(action).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Remover" }));
    fireEvent.click(await screen.findByRole("button", { name: "Sim, remover" }));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
  });

  it("recupera o rascunho, e descartar volta ao que estava", async () => {
    saveDraft(draftKey(scope, "cliente:novo"), draftVersion(undefined), { name: ["Ana"] });
    render(
      <UserScope {...scope}>
        <ActionForm action={vi.fn()} submitLabel="Guardar" draft="cliente:novo">
          <Field label="Nome" name="name" />
        </ActionForm>
      </UserScope>,
    );
    await waitFor(() => expect((screen.getByLabelText("Nome") as HTMLInputElement).value).toBe("Ana"));
    fireEvent.click(await screen.findByRole("button", { name: "Descartar" }));
    await waitFor(() => expect((screen.getByLabelText("Nome") as HTMLInputElement).value).toBe(""));
    expect(window.localStorage.length).toBe(0);
  });
});

describe("rascunhos", () => {
  it("não passam de uma oficina nem de um utilizador para outro", () => {
    saveDraft(draftKey(scope, "cliente:novo"), "1", { name: ["Ana"] });
    expect(readDraft(draftKey(scope, "cliente:novo"), "1")).toEqual({ name: ["Ana"] });
    expect(readDraft(draftKey({ ...scope, workshopId: "oficina-b" }, "cliente:novo"), "1")).toBeNull();
    expect(readDraft(draftKey({ ...scope, userId: "rui" }, "cliente:novo"), "1")).toBeNull();
  });

  it("deixam de servir quando a ficha mudou, passaram três dias ou se saiu", () => {
    const key = draftKey(scope, "cliente:1");
    saveDraft(key, "1", "x");
    expect(readDraft(key, "2")).toBeNull();
    saveDraft(key, "1", "x", 0);
    expect(readDraft(key, "1", 4 * 24 * 60 * 60 * 1000)).toBeNull();
    saveDraft(key, "1", "x");
    window.localStorage.setItem("outra", "fica");
    clearAllDrafts();
    expect(Object.keys(window.localStorage)).toEqual(["outra"]);
  });
});

describe("ComboSelect", () => {
  it("só envia um registo escolhido da lista", () => {
    const { container } = render(
      <form>
        <ComboSelect
          label="Cliente"
          name="customerId"
          required
          options={[
            { id: "1", title: "Ana Silva" },
            { id: "2", title: "Rui Costa" },
          ]}
        />
      </form>,
    );
    const form = container.querySelector("form")!;
    const box = screen.getByRole("combobox") as HTMLInputElement;
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "costa" } });
    expect(new FormData(form).get("customerId")).toBe("");
    expect(form.checkValidity()).toBe(false);
    fireEvent.mouseDown(screen.getByRole("option", { name: "Rui Costa" }));
    expect(new FormData(form).get("customerId")).toBe("2");
    expect(form.checkValidity()).toBe(true);
    fireEvent.change(box, { target: { value: "Rui Cost" } });
    expect(new FormData(form).get("customerId")).toBe("");
  });
});

describe("DataTable", () => {
  it("ordena pelo valor e diz por que coluna está ordenada", () => {
    render(
      <DataTable
        label="Folhas"
        empty="Sem folhas."
        columns={[
          { id: "numero", label: "Número" },
          { id: "total", label: "Total", end: true },
        ]}
        rows={[
          { id: "a", href: "/folhas/a", cells: { numero: "FO-1", total: "1.000,00 €" }, sort: { total: 100000 } },
          { id: "b", href: "/folhas/b", cells: { numero: "FO-2", total: "90,00 €" }, sort: { total: 9000 } },
        ]}
      />,
    );
    const first = () => screen.getByRole("table").querySelector("tbody tr")!.textContent;
    expect(first()).toContain("FO-1");
    fireEvent.click(screen.getByRole("button", { name: "Total" }));
    expect(first()).toContain("FO-2");
    expect(screen.getByRole("columnheader", { name: "Total" }).getAttribute("aria-sort")).toBe("ascending");
  });

  it("explica uma lista vazia", () => {
    render(<DataTable label="Folhas" empty="Sem folhas." columns={[{ id: "a", label: "A" }]} rows={[]} query="xpto" />);
    expect(screen.getByText('Nada encontrado para "xpto".')).toBeTruthy();
  });
});
