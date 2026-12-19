"use client";

import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";

import { EmptyState } from "@/components/empty-state";
import { toastResult } from "@/components/toast";
import { Button, buttonClassName } from "@/components/ui/button";
import { prepareToSend } from "@/lib/preparation/actions";
import type { QueueItem } from "@/lib/preparation/queue";
import type { QuestionView } from "@/lib/questions/types";

import { ApplicationCard } from "./application-card";
import { QuestionCard } from "./question-card";
import { RelevantRoles, type RolesQuestion } from "./relevant-roles";

/** Questions shown before "Show all": a few at a time, so they never bury the applications. */
const QUESTIONS_SHOWN = 3;
/** How often the page looks again while something is being prepared. */
const REFRESH_MS = 10_000;

const underWay = (item: QueueItem) => item.stage === "queued" || item.stage === "preparing";

/** (Xperia fork) The day's screen: the questions first, then the applications to validate, then the ones on their way. */
export function QueueScreen({ items, questions, roles }: { items: QueueItem[]; questions: QuestionView[]; roles: RolesQuestion[] }) {
  const router = useRouter();
  const [all, setAll] = useState(false);
  const ready = items.filter((item) => !underWay(item));
  const coming = items.filter(underWay);
  const asked = new Set(questions.map((question) => question.key));
  const waitingFor = (key: string) => items.filter((item) => item.answers.some((answer) => answer.questionKey === key && answer.value === "")).length;
  // The ones that hold an application back come first.
  const ordered = [...questions].sort((a, b) => waitingFor(b.key) - waitingFor(a.key));
  // Those always show, as a card points up to them; then a few more.
  const shown = all ? ordered : ordered.filter((question, index) => index < QUESTIONS_SHOWN || waitingFor(question.key) > 0);

  const working = coming.some((item) => item.error === null);
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(() => router.refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [working, router]);

  if (items.length === 0 && questions.length === 0 && roles.length === 0) {
    return (
      <div className="px-page pb-16">
        <EmptyState
          icon={CircleCheck}
          title="Nothing to validate"
          className="max-w-[860px]"
          action={
            <Link href="/applications?status=draft" className={buttonClassName("primary")}>
              See your drafts
            </Link>
          }
        >
          Applications wait here once Dossier has reviewed their documents and answered their forms. To get one ready, open a draft and choose Prepare to send in its ⋯ menu.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="flex max-w-[calc(860px+2*var(--gutter))] flex-col gap-9 px-page pb-16">
      {(questions.length > 0 || roles.length > 0) && (
        <Group id="questions" title="Questions for you" count={questions.length + roles.length}>
          {roles.map((question) => (
            <RelevantRoles key={question.profileId} question={question} named={roles.length > 1} />
          ))}
          {shown.map((question) => (
            <QuestionCard key={question.id} question={question} waiting={waitingFor(question.key)} />
          ))}
          {ordered.length > shown.length && (
            <Button variant="text" size="sm" className="self-start" onClick={() => setAll(true)}>
              Show all {ordered.length}
            </Button>
          )}
        </Group>
      )}
      {ready.length > 0 ? (
        <Group id="applications" title="Applications" count={ready.length}>
          {ready.map((item) => (
            <ApplicationCard key={item.applicationId} item={item} asked={asked} />
          ))}
        </Group>
      ) : (
        coming.length === 0 && <p className="text-sm text-muted">No applications to validate right now. To get one ready, open a draft and choose Prepare to send in its ⋯ menu.</p>
      )}
      {coming.length > 0 && (
        <Group id="coming" title="On their way" count={coming.length}>
          <ul className="flex flex-col divide-y divide-line rounded-card border border-line-card bg-card">
            {coming.map((item) => (
              <li key={item.applicationId} className="flex min-w-0 flex-col gap-0.5 px-4 py-3">
                <p className="text-sm break-words">
                  <Link href={`/applications/${item.applicationId}`} className="font-medium">
                    {item.role}
                  </Link>
                  {item.company && <span className="text-muted"> · {item.company}</span>}
                </p>
                <p className="text-meta break-words text-muted">{item.error ?? (item.stage === "preparing" ? "Being prepared: the review and the form take a few minutes." : "Next in line.")}</p>
                {item.error && <PrepareNow id={item.applicationId} />}
              </li>
            ))}
          </ul>
        </Group>
      )}
    </div>
  );
}

/** For one the month's AI budget holds back: the user may go ahead all the same. */
function PrepareNow({ id }: { id: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="text"
      size="sm"
      className="self-start"
      aria-disabled={pending || undefined}
      onClick={() => !pending && startTransition(async () => void (toastResult(await prepareToSend({ id })).ok && router.refresh()))}
    >
      Prepare it now
    </Button>
  );
}

function Group({ id, title, count, children }: { id: string; title: string; count: number; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="flex min-w-0 scroll-mt-28 flex-col gap-4">
      <h2 id={`${id}-heading`} className="font-serif text-section">
        {title} <span className="text-muted tabular-nums">{count}</span>
      </h2>
      {children}
    </section>
  );
}
