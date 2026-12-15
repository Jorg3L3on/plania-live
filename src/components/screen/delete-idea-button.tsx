"use client";

import { X } from "lucide-react";
import { useActionState } from "react";
import { deleteIdeaAction, type DeleteIdeaState } from "@/app/actions/ideas";
import { Button } from "@/components/ui/button";

/** Shown only for ideas still `pending`; the server refuses once Plania has picked one up. */
export function DeleteIdeaButton({ id }: { id: string }) {
  const [state, action, pending] = useActionState<DeleteIdeaState, FormData>(deleteIdeaAction, { status: "idle" });
  return (
    <form action={action} className="flex shrink-0 flex-col items-end">
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="ghost" size="icon-xs" disabled={pending} aria-label="Borrar idea" title="Borrar idea">
        <X />
      </Button>
      {state.status === "error" && <span className="text-xs text-destructive">{state.message}</span>}
    </form>
  );
}
