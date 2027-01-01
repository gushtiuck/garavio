import { Banner } from "@/components/ui";

export function DraftNote({ onDiscard }: { onDiscard: () => void }) {
  return (
    <Banner
      tone="info"
      action={
        <button type="button" onClick={onDiscard} className="btn btn-secondary btn-sm">
          Descartar
        </button>
      }
    >
      Recuperámos o que tinha escrito e ainda não guardou.
    </Banner>
  );
}
