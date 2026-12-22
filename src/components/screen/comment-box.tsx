"use client";

import { useId, useRef, useState } from "react";
import { ANSWER_MAX } from "@/lib/answers";
import { useSend } from "./use-send";

/** «Comentario para el PO»: a note on one task. It approves nothing, so it asks for no passkey. */
export function CommentBox({ slug, project, taskKey }: { slug: string; project: string; taskKey: string }) {
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  const id = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  const { send, pending, error } = useSend(() => {
    setText("");
    setSent(true);
    area.current?.focus();
  });
  const length = text.trim().length;
  return (
    <form
      className="lt-comment"
      onSubmit={(e) => {
        e.preventDefault();
        if (!pending && length > 0 && length <= ANSWER_MAX) send({ action: "comment", project: slug, key: taskKey, text: text.trim() });
      }}
    >
      <label htmlFor={id}>Comentario para el PO de {project}</label>
      <textarea
        ref={area}
        id={id}
        className="cor-textarea"
        rows={4}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setSent(false);
        }}
      />
      <div className="lt-comment-foot">
        <span className={error || length > ANSWER_MAX ? "lt-bad" : "lt-cap"} role="status">
          {error ?? (length > ANSWER_MAX ? `Son ${length} caracteres; caben ${ANSWER_MAX}.` : sent ? "Comentario guardado. Plania lo recoge sola." : "No aprueba nada: el PO lo lee y decide qué hacer.")}
        </span>
        <button type="submit" className="cor-btn primary" disabled={pending || length === 0 || length > ANSWER_MAX}>
          {pending ? "Enviando…" : "Enviar comentario"}
        </button>
      </div>
    </form>
  );
}
