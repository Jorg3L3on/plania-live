import Link from "next/link";
import { reasonWord, SENT_WORDS, STATUS_WORDS, taskHref, waitingHref, type AnswerView } from "@/lib/answers";
import { Withdraw } from "./answer-state";
import { RelativeTime } from "./local-time";

/** Answers and comments with what became of each, newest first. */
export function AnswerList({ answers, titles }: { answers: AnswerView[]; titles?: Record<string, string> }) {
  return (
    <ul className="lt-answers">
      {answers.map((a) => (
        <li key={a.id} className="lt-glass flat lt-answer">
          {titles && (
            <Link href={a.card ? waitingHref(a.project, { id: a.card }) : taskHref(a.project, a.key ?? "")} className="lt-answer-head">
              <span className="lt-toca-chip">{titles[a.project] ?? a.project}</span>
              <b>{a.title}</b>
            </Link>
          )}
          <p className="lt-said">
            <b>{SENT_WORDS[a.action]}</b>
            {a.text && <span>«{a.text}»</span>}
          </p>
          <span className={`lt-cap${a.status === "refused" ? " lt-bad" : a.status === "applied" ? " lt-good" : ""}`}>
            {STATUS_WORDS[a.status]}
            {a.status === "refused" && `: ${reasonWord(a.reason)}`} · <RelativeTime iso={a.updatedAt} />
          </span>
          {a.status === "pending" && <Withdraw id={a.id} />}
        </li>
      ))}
    </ul>
  );
}
