import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { NoAccess } from "@/components/auth/no-access";
import { LocalTime, RelativeTime } from "@/components/screen/local-time";
import { Shell } from "@/components/screen/shell";
import { getDb } from "@/db";
import { cn } from "@/lib/utils";
import { estimateHeadroom, FREE_TIERS, getUsage, type DoorHits, type Headroom } from "@/server/usage";
import { requireViewer } from "@/server/viewer";

export const metadata: Metadata = { title: "Uso · Plania Light" };

const DOOR_LABELS: Record<DoorHits["door"], string> = {
  sync: "/api/sync (30 por minuto por IP)",
  mcp: "/api/mcp (120 por minuto por IP)",
  ideas: "Ideas (20 por día)",
};

const nf = new Intl.NumberFormat("es");

/** Owner-only: Light's own limits and rough headroom against the free tiers. Read-only. */
export default function UsagePage() {
  return (
    <Suspense fallback={<div className="mx-auto h-40 w-full max-w-6xl animate-pulse px-6 pt-20" />}>
      <UsageContent />
    </Suspense>
  );
}

async function UsageContent() {
  const viewer = await requireViewer();
  if (viewer.access !== "owner") return <NoAccess name={viewer.name} />;

  const u = await getUsage(getDb());
  const headroom = estimateHeadroom(u);

  return (
    <Shell>
      <main className="flex flex-col gap-8">
        <section className="flex flex-col gap-2 pt-2">
          <Link href="/" className="text-sm text-muted-foreground hover:text-foreground">
            ← Proyectos
          </Link>
          <h1 className="text-2xl font-semibold sm:text-3xl">Uso</h1>
          <p className="text-sm text-muted-foreground">Lo que Light gasta de sus propios límites y de los planes gratuitos.</p>
        </section>

        <div className="grid gap-8 md:grid-cols-2">
          <Section title="Sincronización">
            <dl className="grid grid-cols-2 gap-4">
              <Stat label="Syncs en total" value={nf.format(u.syncCount)} />
              <Stat label="Últimas 24 h" value={nf.format(u.syncsLastDay)} />
            </dl>
            <p className="text-sm text-muted-foreground">
              {u.lastSyncAt ? (
                <>
                  Última: <LocalTime iso={u.lastSyncAt.toISOString()} withDate /> (
                  <RelativeTime iso={u.lastSyncAt.toISOString()} />)
                  {!u.lastOk && <span className="text-te-toca"> · el último envío no se guardó</span>}
                </>
              ) : (
                "Plania local aún no ha sincronizado."
              )}
            </p>
          </Section>

          <Section title="Ideas">
            <dl>
              <Stat label={`de ${u.ideasLimit} en la ventana de 24 h`} value={nf.format(u.ideasUsed)} />
            </dl>
            <Meter used={u.ideasUsed} limit={u.ideasLimit} />
            <p className="text-sm text-muted-foreground">
              {u.ideasResetAt ? (
                <>
                  Se reinicia: <LocalTime iso={u.ideasResetAt.toISOString()} withDate />
                </>
              ) : (
                "Sin ideas en las últimas 24 h."
              )}
            </p>
          </Section>
        </div>

        <Section title="Peticiones rechazadas por límite">
          <ul className="divide-y text-sm">
            {u.hits.map((h) => (
              <li key={h.door} className="flex items-baseline justify-between gap-3 py-2">
                <span className="font-mono text-xs text-foreground/80">{DOOR_LABELS[h.door]}</span>
                <span className={cn("tabular-nums", h.rejected > 0 && "text-te-toca")}>{nf.format(h.rejected)}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">En la ventana que sigue abierta de cada límite.</p>
        </Section>

        <Section title="Planes gratuitos">
          <ul className="flex flex-col gap-5">
            {headroom.map((h) => (
              <HeadroomRow key={h.label} h={h} />
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            Cifras de Vercel Hobby y Neon Free consultadas el {FREE_TIERS.checkedOn} en su documentación
            (vercel.com/docs/plans/hobby, neon.com/docs/introduction/plans). Proyección aproximada a 30 días desde las
            últimas 24 h.
          </p>
        </Section>

        <Section title="Filas por tabla">
          <ul className="grid gap-x-8 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {u.rows.map((r) => (
              <li key={r.table} className="flex items-baseline justify-between gap-3 border-b py-1.5">
                <span className="font-mono text-xs text-foreground/80">{r.table}</span>
                <span className="tabular-nums">{nf.format(r.count)}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            La actividad se reemplaza en cada sync (máximo 300) y cada sync borra los contadores de límite vencidos.
          </p>
        </Section>
      </main>
    </Shell>
  );
}

function formatAmount(n: number, unit: string): string {
  if (unit === "bytes") return n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(2)} GB` : `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${nf.format(n)} ${unit}`;
}

function HeadroomRow({ h }: { h: Headroom }) {
  const pct = h.limit > 0 ? (h.used / h.limit) * 100 : 0;
  return (
    <li className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="font-medium">{h.label}</span>
        <span className={cn("tabular-nums text-muted-foreground", pct >= 80 && "text-te-toca")}>
          {formatAmount(h.used, h.unit)} de {formatAmount(h.limit, h.unit)} · {pct < 1 && pct > 0 ? "<1" : Math.round(pct)} %
        </span>
      </div>
      <Meter used={h.used} limit={h.limit} />
      <p className="text-xs text-muted-foreground">{h.note}</p>
    </li>
  );
}

function Meter({ used, limit }: { used: number; limit: number }) {
  const pct = limit > 0 ? Math.min(100, (used / limit) * 100) : 0;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" role="meter" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used}>
      <div className={cn("h-full rounded-full bg-in-progress", pct >= 80 && "bg-te-toca")} style={{ width: `${pct}%` }} />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <dd className="text-3xl font-semibold tabular-nums">{value}</dd>
      <dt className="text-xs text-muted-foreground">{label}</dt>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}
