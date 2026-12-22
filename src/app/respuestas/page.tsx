import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NoAccess } from "@/components/auth/no-access";
import { AnswerList } from "@/components/screen/answer-list";
import { Shell, waitingOf } from "@/components/screen/shell";
import { ReviewSkeleton } from "@/components/screen/skeletons";
import { readAnswers, readHome, readPulse } from "@/server/screen-data";
import { requireViewer } from "@/server/viewer";

export const metadata: Metadata = { title: "Lo que respondiste · Plania Light" };

export default function AnswersPage() {
  return (
    <Suspense fallback={<ReviewSkeleton />}>
      <AnswersContent />
    </Suspense>
  );
}

/** Every answer and comment left from Light, and what Plania did with it. */
async function AnswersContent() {
  const viewer = await requireViewer();
  if (viewer.access !== "owner") return <NoAccess name={viewer.name} />;
  const [home, pulse, answers] = await Promise.all([readHome(), readPulse(), readAnswers()]);
  return (
    <Shell wide pulse={pulse} waiting={waitingOf(home.projects)}>
      <main className="lt-review">
        <div className="lt-review-top">
          <Link href="/" className="lt-ctl">
            ← Corriente
          </Link>
        </div>
        <header className="lt-review-head">
          <h1 className="cor-h1">Lo que respondiste</h1>
          <p className="lt-review-said">{answers.length ? "Tus respuestas y comentarios desde Light, y qué hizo Plania con cada uno." : "Todavía no has respondido nada desde aquí."}</p>
        </header>
        <AnswerList answers={answers} titles={Object.fromEntries(home.projects.map((p) => [p.slug, p.title]))} />
      </main>
    </Shell>
  );
}
