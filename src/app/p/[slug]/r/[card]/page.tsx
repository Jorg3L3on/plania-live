import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NoAccess } from "@/components/auth/no-access";
import { AnswerState } from "@/components/screen/answer-state";
import { LocalTime } from "@/components/screen/local-time";
import { UpdateNotice } from "@/components/screen/notices";
import { Responder } from "@/components/screen/responder";
import { Shell, waitingOf } from "@/components/screen/shell";
import { ReviewSkeleton } from "@/components/screen/skeletons";
import { standing, taskHref, unansweredFirst, waitingHref } from "@/lib/answers";
import { waitingAcross } from "@/lib/insight";
import { hasPasskey, readAnswers, readHome, readPulse } from "@/server/screen-data";
import { requireViewer } from "@/server/viewer";

export const metadata: Metadata = { title: "Te toca · Plania Light" };

export default function ReviewPage({ params }: PageProps<"/p/[slug]/r/[card]">) {
  return (
    <Suspense fallback={<ReviewSkeleton />}>
      <ReviewContent params={params} />
    </Suspense>
  );
}

/** One thing that waits, in full: its photos, what changed, what was assumed, what the owner already said, and the
 *  answer. Once answered, or once it no longer waits, what became of the answer. */
async function ReviewContent({ params }: Pick<PageProps<"/p/[slug]/r/[card]">, "params">) {
  const viewer = await requireViewer();
  if (viewer.access !== "owner") return <NoAccess name={viewer.name} />;

  const { slug, card: id } = await params;
  const [home, pulse, answers, canPasskey] = await Promise.all([readHome(), readPulse(), readAnswers(), hasPasskey(viewer.userId ?? "")]);
  const project = home.projects.find((p) => p.slug === slug);
  const last = answers.find((a) => a.card === id) ?? null;
  if (!project) notFound();

  const all = waitingAcross(home.projects).items;
  const here = all.filter((w) => w.slug === slug);
  const item = here.find((w) => w.card?.id === id) ?? null;
  const card = item?.card ?? null;
  const key = item?.key ?? last?.key ?? null;
  const answered = standing(answers, card);
  // Answered, or no longer waiting: the newer round of the same work, and the next thing still to answer.
  const newer = item ? null : (here.find((w) => w.card && key && w.key === key) ?? null);
  const left = unansweredFirst(all, answers).filter((w) => w.card?.actions.length && w.card.id !== id && !standing(answers, w.card));
  const next = left[0] ?? null;
  const shown = answered ?? (item && last?.status !== "refused" ? null : last);
  const open = item && card && !answered;
  // The listed title is often the start of the card's own text: then the text alone says it.
  const said = open && item.about && !card.body.startsWith(item.title.replace(/…$/, "").trimEnd()) ? item.title : null;

  return (
    <Shell wide pulse={pulse} waiting={waitingOf(home.projects)}>
      <UpdateNotice state={home.state} />
      <main className={`lt-review${card?.photos.length ? " shots" : ""}`}>
        <div className="lt-review-top">
          <Link href={`/p/${slug}`} className="lt-ctl">
            ← {project.title}
          </Link>
          {key && (
            <Link href={taskHref(slug, key)} className="cor-key lt-review-key">
              {key} · comentar
            </Link>
          )}
        </div>
        <header className="lt-review-head">
          {open && (
            <span className="cor-label amber lt-toca-label">
              <span aria-hidden className="cor-you" />
              Te toca{card.round ? ` · ronda ${card.round}` : ""}
            </span>
          )}
          <h1 className="cor-h1">{item ? (item.about ?? item.title) : (last?.title ?? "Eso ya no espera nada")}</h1>
          {said && <p className="lt-review-said">{said}</p>}
        </header>

        {shown && <AnswerState answer={shown} />}
        {!item && !last && <p className="cor-text">Se respondió en otro lado o Plania lo cerró.</p>}
        {(newer?.card || (!open && next)) && (
          <div className="lt-rbar-row start">
            {newer?.card && (
              <Link href={waitingHref(slug, newer.card)} className="cor-btn primary">
                {newer.card.round ? `Ver la ronda ${newer.card.round}` : "Ver lo que espera ahora"}
              </Link>
            )}
            {!open && next && next !== newer && (
              <Link href={waitingHref(next.slug, next.card)} className={`cor-btn ${newer ? "secondary" : "primary"}`}>
                Seguir con lo que espera · {left.length}
              </Link>
            )}
          </div>
        )}

        {open && (
            <Responder key={card.id} slug={slug} project={project.title} title={item.about ?? item.title} card={card} canPasskey={canPasskey}>
            {card.body && <p className="lt-review-body">{card.body}</p>}
            {card.actions.length === 0 && <p className="cor-notice lt-review-mac">Esto se responde en Plania, en tu Mac.</p>}
            {!card.actions.includes("choose") && card.options.length > 0 && <Lines title="Opciones" items={card.options.map((o) => ({ b: o.label, line: o.effect }))} />}
            <Lines title="Qué cambió" items={card.changed.map((c) => ({ b: c.line ? null : c.title, line: c.line }))} />
            <Lines title="Lo que se asumió" items={card.assumed.map((line) => ({ b: null, line }))} />
            <Lines title="Lo que se encontró" items={card.findings.map((line) => ({ b: null, line }))} />
            {card.rounds.length > 0 && (
              <section className="lt-rsec">
                <h2>Lo que ya dijiste</h2>
                <ol className="lt-rounds">
                  {card.rounds.map((r) => (
                    <li key={r.n}>
                      <span className="cor-cap">
                        Ronda {r.n} · <LocalTime iso={r.at} withDate />
                      </span>
                      <span>«{r.said}»</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}
            </Responder>
        )}
      </main>
    </Shell>
  );
}

function Lines({ title, items }: { title: string; items: { b: string | null; line: string | null }[] }) {
  if (items.length === 0) return null;
  return (
    <section className="lt-rsec">
      <h2>{title}</h2>
      <ul className="lt-dots">
        {items.map((i, n) => (
          <li key={n}>
            {i.b && <b>{i.b}</b>}
            {i.b && i.line && " "}
            {i.line}
          </li>
        ))}
      </ul>
    </section>
  );
}
