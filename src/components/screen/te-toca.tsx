"use client";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { ProjectData } from "@/contract/light-contract";
import { RAIL_LABELS } from "@/lib/rail";

const KIND_LABELS = { question: "Pregunta", plan: "Plan", delivery: "Entrega", step: "Paso" } as const;

/** «Te toca · N»: things waiting on the owner. Light only shows titles; answering happens in Plania. */
export function TeToca({ teToca, projectTitle }: { teToca: ProjectData["te_toca"]; projectTitle: string }) {
  if (teToca.count === 0) return null;
  return (
    <Popover>
      <PopoverTrigger
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-te-toca/15 px-3 py-1 text-xs font-semibold text-te-toca ring-1 ring-te-toca/40 transition-colors hover:bg-te-toca/25 focus-visible:ring-2 focus-visible:outline-none"
        aria-label={`Te toca ${teToca.count} en ${projectTitle}`}
      >
        <span className="size-1.5 rounded-full bg-te-toca" aria-hidden />
        Te toca · {teToca.count}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80">
        <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{projectTitle}</p>
        <ul className="space-y-2">
          {teToca.items.map((item, i) => (
            <li key={i} className="text-sm">
              <span className="block leading-snug">{item.title}</span>
              <span className="text-xs text-muted-foreground">
                {KIND_LABELS[item.kind]} · {RAIL_LABELS[item.column]}
              </span>
            </li>
          ))}
          {teToca.items.length < teToca.count && (
            <li className="text-xs text-muted-foreground">y {teToca.count - teToca.items.length} más</li>
          )}
        </ul>
        <p className="mt-3 border-t pt-3 text-sm font-medium text-te-toca">Respóndela en Plania</p>
      </PopoverContent>
    </Popover>
  );
}
