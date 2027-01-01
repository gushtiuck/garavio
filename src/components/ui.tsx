import { CircleAlert, CircleCheck, Info, Inbox, TriangleAlert } from "lucide-react";

export type BannerTone = "info" | "success" | "warning" | "error";

const BANNERS = {
  info: { box: "banner-info", icon: Info, color: "text-brand-teal" },
  success: { box: "banner-success", icon: CircleCheck, color: "text-brand-teal" },
  warning: { box: "banner-warning", icon: TriangleAlert, color: "text-amber-600" },
  error: { box: "banner-error", icon: CircleAlert, color: "text-red-700" },
} as const;

/** Aviso de contexto, junto do que ele explica. Confirmações rápidas vão para `notify`. */
export function Banner({
  tone = "info",
  title,
  action,
  className = "",
  children,
}: {
  tone?: BannerTone;
  title?: string;
  action?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}) {
  const { box, icon: Icon, color } = BANNERS[tone];
  return (
    <div
      role={tone === "error" ? "alert" : tone === "info" ? undefined : "status"}
      className={`banner ${box} flex flex-wrap items-start gap-x-3 gap-y-2 ${className}`}
    >
      <Icon className={`mt-0.5 size-4 shrink-0 ${color}`} aria-hidden />
      <div className="min-w-0 flex-1 basis-48">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({
  children,
  action,
}: {
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-slate-600">
      <Inbox className="size-6 text-slate-400" aria-hidden />
      <div>{children}</div>
      {action}
    </div>
  );
}

function Bone({ className }: { className: string }) {
  return <div className={`animate-pulse rounded-lg bg-slate-200 motion-reduce:animate-none ${className}`} />;
}

/** Ocupa o lugar do ecrã enquanto os dados chegam. */
export function PageSkeleton() {
  return (
    <div role="status" className="card space-y-5">
      <span className="sr-only">A carregar...</span>
      <div className="flex items-center justify-between gap-3">
        <Bone className="h-7 w-48" />
        <Bone className="h-10 w-32" />
      </div>
      <Bone className="h-11 w-full" />
      <div className="space-y-4">
        {[0, 1, 2, 3, 4].map((row) => (
          <div key={row} className="flex items-center gap-4">
            <Bone className="h-5 w-1/4" />
            <Bone className="h-5 flex-1" />
            <Bone className="h-5 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}
