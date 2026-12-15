"use client";

import { useActionState, useState } from "react";
import { leaveIdeaAction, type LeaveIdeaState } from "@/app/actions/ideas";
import { cn } from "@/lib/utils";
import { IDEA_TEXT_MAX } from "@/server/ideas";

type ProjectOption = { slug: string; title: string };

/**
 * «Dejar idea», drawn as Plania's Pedir bar at the foot of the page: project, text (≤ 2,000) and the page's one white
 * button. It is Light's only write. The server checks everything again.
 */
export function IdeaBar({ projects, defaultProject }: { projects: ProjectOption[]; defaultProject?: string }) {
  const [state, action, pending] = useActionState<LeaveIdeaState, FormData>(leaveIdeaAction, { status: "idle" });
  // A new key after each stored idea remounts the fields, which clears the text.
  const formKey = state.status === "ok" ? state.id : "form";
  return (
    <section aria-label="Dejar idea" className="cor-pedir">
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
        <p role="status" className={cn("cor-pedir-said", state.status === "error" && "bad")}>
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
  const title = props.projects.find((p) => p.slug === project)?.title;
  return (
    <form action={props.action} className="cor-pedir-shell">
      {props.lockProject ? (
        <input type="hidden" name="project" value={props.project} />
      ) : (
        <>
          <select
            name="project"
            aria-label="Proyecto"
            value={project}
            onChange={(e) => setProject(e.target.value)}
            required
            className="cor-select cor-pedir-pick"
          >
            {props.projects.map((p) => (
              <option key={p.slug} value={p.slug}>
                {p.title}
              </option>
            ))}
          </select>
          <span className="cor-pedir-sep" aria-hidden />
        </>
      )}
      <textarea
        name="text"
        aria-label="Idea"
        placeholder={title ? `Una idea para ${title}: Plania la recoge en la próxima sincronización…` : "Una idea para Plania…"}
        rows={1}
        required
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="cor-pedir-text"
      />
      {length > IDEA_TEXT_MAX * 0.8 && (
        <span className={cn("cor-pedir-count", tooLong && "bad")}>
          {length.toLocaleString("es")} / {IDEA_TEXT_MAX.toLocaleString("es")}
        </span>
      )}
      <button type="submit" className="cor-btn primary" disabled={props.pending || length === 0 || tooLong}>
        {props.pending ? "Dejando…" : "Dejar idea"}
      </button>
    </form>
  );
}
