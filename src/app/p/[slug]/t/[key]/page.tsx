import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NoAccess } from "@/components/auth/no-access";
import { AnswerList } from "@/components/screen/answer-list";
import { CommentBox } from "@/components/screen/comment-box";
import { PR_STATE_LABELS } from "@/components/screen/project";
import { Shell, waitingOf } from "@/components/screen/shell";
import { ReviewSkeleton } from "@/components/screen/skeletons";
import { waitingHref } from "@/lib/answers";
import { taskTitle } from "@/lib/insight";
import { statusWord } from "@/lib/orbitas";
import { IDEA_STAGE_LABELS } from "@/lib/rail";
import { readAnswers, readHome, readPulse } from "@/server/screen-data";
import { requireViewer } from "@/server/viewer";

export const metadata: Metadata = { title: "Comentar · Plania Light" };

export default function TaskPage({ params }: PageProps<"/p/[slug]/t/[key]">) {
  return (
    <Suspense fallback={<ReviewSkeleton />}>
      <TaskContent params={params} />
    </Suspense>
  );
}

/** One initiative or idea: where it stands, what the owner said about it from here, and a box to say more. */
async function TaskContent({ params }: Pick<PageProps<"/p/[slug]/t/[key]">, "params">) {
  const viewer = await requireViewer();
  if (viewer.access !== "owner") return <NoAccess name={viewer.name} />;

  const { slug, key } = await params;
  const [home, pulse, answers] = await Promise.all([readHome(), readPulse(), readAnswers()]);
  const project = home.projects.find((p) => p.slug === slug);
  if (!project) notFound();
  const { data } = project;
  const mine = answers.filter((a) => a.project === slug && a.key === key);
  const listed = taskTitle(data, key);
  const title = listed ?? mine[0]?.title;
  if (!title) notFound();
  const initiative = data.initiatives.find((i) => i.key === key);
  const idea = data.ideas.find((i) => i.key === key);
  const card = data.te_toca.items.find((t) => t.key === key && t.card)?.card ?? null;
  const pr = initiative?.pr;

  return (
    <Shell wide pulse={pulse} waiting={waitingOf(home.projects)}>
      <main className="lt-review">
        <div className="lt-review-top">
          <Link href={`/p/${slug}`} className="lt-ctl">
            ← {project.title}
          </Link>
          <span className="cor-key lt-review-key">{key}</span>
        </div>
        <header className="lt-review-head">
          <span className="cor-label">{initiative ? statusWord(initiative.status) : idea ? `Idea · ${IDEA_STAGE_LABELS[idea.stage]}` : listed ? "Te espera" : "Ya no está abierta"}</span>
          <h1 className="cor-h1">{title}</h1>
          {initiative?.next_action && <p className="lt-review-said">{initiative.next_action}</p>}
          {pr && (
            <a href={pr.url} target="_blank" rel="noreferrer noopener" className="lt-cap">
              PR #{pr.number} {PR_STATE_LABELS[pr.state]} ↗
            </a>
          )}
        </header>
        {card && (
          <Link href={waitingHref(slug, card)} className="cor-btn amber lt-review-card">
            {card.actions.length ? "Te espera: revisar y responder" : "Te espera: ver de qué se trata"}
          </Link>
        )}
        {listed && <CommentBox slug={slug} project={project.title} taskKey={key} />}
        {mine.length > 0 && (
          <section className="lt-rsec">
            <h2>Lo que dijiste desde aquí</h2>
            <AnswerList answers={mine} />
          </section>
        )}
      </main>
    </Shell>
  );
}
