"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Banner } from "@/components/ui";
import { findDuplicatesAction } from "@/modules/duplicates/actions";
import type { Duplicate } from "@/modules/duplicates/repo";

const PAUSE_MS = 500;
const FIELDS = { cliente: ["nif", "phone", "mobile", "email"], viatura: ["plate", "vin"] } as const;
const PATHS = { cliente: "/clientes", viatura: "/veiculos" } as const;

/** Avisa, enquanto se escreve, que já existe uma ficha com os mesmos dados. */
export function DuplicateGuard({
  kind,
  exceptId = null,
}: {
  kind: keyof typeof FIELDS;
  exceptId?: string | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [found, setFound] = useState<Duplicate[]>([]);

  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    let timer = 0;
    let round = 0;
    let last = "";
    const check = () => {
      const data = new FormData(form);
      const values = Object.fromEntries(
        FIELDS[kind].map((name) => [name, String(data.get(name) ?? "").trim()]),
      );
      const text = JSON.stringify(values);
      if (text === last) return;
      last = text;
      const current = ++round;
      if (!Object.values(values).some(Boolean)) {
        setFound([]);
        return;
      }
      findDuplicatesAction({ kind, exceptId, ...values })
        .then((items) => {
          if (current === round) setFound(items);
        })
        // É só uma ajuda: sem resposta, o servidor volta a verificar ao guardar.
        .catch((error) => console.error(error));
    };
    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(check, PAUSE_MS);
    };
    later();
    form.addEventListener("input", later);
    return () => {
      round += 1;
      window.clearTimeout(timer);
      form.removeEventListener("input", later);
    };
  }, [exceptId, kind]);

  return (
    <div ref={ref} className={found.length > 0 ? "space-y-2" : "hidden"}>
      {found.map((item) => (
        <Banner
          key={item.id}
          tone="warning"
          action={
            <Link href={`${PATHS[kind]}/${item.id}`} className="btn btn-secondary btn-sm">
              Abrir ficha
            </Link>
          }
        >
          {item.title} já tem {item.reason}.
        </Banner>
      ))}
    </div>
  );
}
