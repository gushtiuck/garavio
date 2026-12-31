"use client";

import { Fragment, useEffect, useState } from "react";

/**
 * O Next guarda as páginas visitadas escondidas, com o que lá se escreveu.
 * Ao sair, isto recria o conteúdo para o formulário abrir sempre limpo. Também o
 * recria quando `version` muda, ou seja, quando o servidor traz dados mais recentes.
 */
export function FreshForm({
  version = "",
  children,
}: {
  version?: string;
  children: React.ReactNode;
}) {
  const [visit, setVisit] = useState(0);

  useEffect(() => () => setVisit((current) => current + 1), []);

  return <Fragment key={`${visit}:${version}`}>{children}</Fragment>;
}
