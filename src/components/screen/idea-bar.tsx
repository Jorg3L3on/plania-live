"use client";

import { useActionState, useState } from "react";
import { leaveIdeaAction, type LeaveIdeaState } from "@/app/actions/ideas";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { IDEA_TEXT_MAX } from "@/server/ideas";

type ProjectOption = { slug: string; title: string };

/** «Dejar idea»: project, text (≤ 2,000) and the button. The server checks everything again. */
export function IdeaBar({ projects, defaultProject }: { projects: ProjectOption[]; defaultProject?: string }) {
  const [state, action, pending] = useActionState<LeaveIdeaState, FormData>(leaveIdeaAction, { status: "idle" });
  // A new key after each stored idea remounts the fields, which clears the text.
  const formKey = state.status === "ok" ? state.id : "form";
  return (
    <section aria-label="Dejar idea" className="flex flex-col gap-2">
      <IdeaForm
        key={formKey}
        action={action}
        pending={pending}
        projects={projects}
        project={state.status === "error" ? state.project : (defaultProject ?? projects[0]?.slug ?? "")}
        text={state.status === "error" ? state.text : ""}
        lockProject={!!defaultProject}
      />
      {state.status !== "idle" && (
        <p role="status" className={cn("text-sm", state.status === "error" ? "text-destructive" : "text-muted-foreground")}>
          {state.message}
        </p>
      )}
    </section>
  );
}

function IdeaForm(props: {
  action: (form: FormData) => void;
  pending: boolean;
  projects: ProjectOption[];
  project: string;
  text: string;
  lockProject: boolean;
}) {
  // Controlled, so React's reset after a submit doesn't wipe a refused idea.
  const [text, setText] = useState(props.text);
  const [project, setProject] = useState(props.project);
  const length = text.trim().length;
  const tooLong = length > IDEA_TEXT_MAX;
  return (
    <form action={props.action} className="flex flex-col gap-2 rounded-xl border bg-card p-3 sm:flex-row sm:items-start">
      {props.lockProject ? (
        <input type="hidden" name="project" value={props.project} />
      ) : (
        <select
          name="project"
          aria-label="Proyecto"
          value={project}
          onChange={(e) => setProject(e.target.value)}
          required
          className="h-9 shrink-0 rounded-md border bg-background px-2 text-sm sm:w-44"
        >
          {props.projects.map((p) => (
            <option key={p.slug} value={p.slug}>
              {p.title}
            </option>
          ))}
        </select>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <textarea
          name="text"
          aria-label="Idea"
          placeholder="Una idea para Plania…"
          rows={1}
          required
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="field-sizing-content max-h-48 min-h-9 w-full resize-none rounded-md border bg-background px-3 py-1.5 text-sm"
        />
        {length > IDEA_TEXT_MAX * 0.8 && (
          <span className={cn("text-xs tabular-nums", tooLong ? "text-destructive" : "text-muted-foreground")}>
            {length.toLocaleString("es")} / {IDEA_TEXT_MAX.toLocaleString("es")}
          </span>
        )}
      </div>
      <Button type="submit" disabled={props.pending || length === 0 || tooLong} className="shrink-0">
        {props.pending ? "Dejando…" : "Dejar idea"}
      </Button>
    </form>
  );
}
