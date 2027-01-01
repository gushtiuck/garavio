import Image from "next/image";

const PLACES = {
  /** Páginas de entrada. */
  page: {
    own: "mx-auto max-h-36 max-w-full object-contain",
    garavio: "mx-auto h-auto w-52",
  },
  sidebar: {
    own: "max-h-24 max-w-44 object-contain",
    garavio: "h-auto w-40 object-contain",
  },
  header: {
    own: "h-10 max-w-28 shrink-0 object-contain",
    garavio: "h-10 w-auto shrink-0",
  },
  /** Menu recolhido. */
  symbol: {
    own: "h-9 w-12 object-contain",
    garavio: "h-9 w-9 object-contain",
  },
} as const;

/** Logotipo da empresa; enquanto não houver um carregado, o da Garavio. */
export function BrandLogo({
  place,
  logoUrl,
}: {
  place: keyof typeof PLACES;
  logoUrl: string | null;
}) {
  if (logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logoUrl}
        alt="Logotipo da oficina"
        className={PLACES[place].own}
      />
    );
  }
  const symbol = place === "symbol";
  return (
    <Image
      src={symbol ? "/brand/symbol.png" : "/brand/logo.png"}
      alt="Garavio Manager"
      width={symbol ? 64 : 240}
      height={symbol ? 64 : 140}
      className={PLACES[place].garavio}
      priority
    />
  );
}
