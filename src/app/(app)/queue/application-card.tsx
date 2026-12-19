"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type ReactNode } from "react";

import { changeStatus } from "@/components/change-status";
import { toast, toastResult } from "@/components/toast";
import { Button, buttonClassName } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ApplicationStatus, SentVia } from "@/generated/prisma/enums";
import { AI_INSTRUCTIONS_WARNING } from "@/lib/ai/untrusted";
import { formatShortCalendarDate } from "@/lib/dates";
import { fitWords, NO_COVERAGE } from "@/lib/posting-coverage";
import { approvePreparation, dropPreparation, prepareToSend, snoozePreparation } from "@/lib/preparation/actions";
import type { QueueItem } from "@/lib/preparation/queue";

import { AnswerRows, needsAnswer } from "./answer-rows";
import { QuestionCard } from "./question-card";

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const hostOf = (url: string) => new URL(url).hostname.replace(/^www\./, "");

/**
 * (Xperia fork) One application made ready: what to know, what still needs
 * the user, what to read before sending, and the link to its form. Opening it
 * is what validates it; only "Yes, I sent it" marks it as sent.
 */
export function ApplicationCard({ item, asked }: { item: QueueItem; /** The shared questions shown above, by key. */ asked: ReadonlySet<string> }) {
  const router = useRouter();
  const heading = useId();
  const [pending, startTransition] = useTransition();
  const [opened, setOpened] = useState(false);
  const [again, setAgain] = useState(false);
  const [dropping, setDropping] = useState(false);

  const { applicationId: id, openUrl, copyOnly, questions, review } = item;
  const missing = item.answers.filter(needsAnswer);
  // What the user should read: what a model wrote, what they said another time, and what Dossier isn't sure of.
  const toRead = item.answers.filter((answer) => !needsAnswer(answer) && answer.value !== "" && answer.by !== "user" && (answer.review || answer.by === "ai"));
  const rest = item.answers.filter((answer) => !missing.includes(answer) && !toRead.includes(answer));
  const doubts = questions.length + missing.length;
  const wasOpened = !again && (opened || item.approvedAt !== null || item.filledAt !== null);

  const act = (work: () => ReturnType<typeof snoozePreparation>, after?: () => void) =>
    startTransition(async () => {
      if (!toastResult(await work()).ok) return;
      after?.();
      router.refresh();
    });
  // Not awaited: the link opens the form at once, as a phone only lets a tap do.
  const validate = () => {
    setOpened(true);
    setAgain(false);
    void approvePreparation({ id }).then((result) => {
      if (!result.ok) toast(result.error);
    });
  };
  const later = () =>
    startTransition(async () => {
      const result = await snoozePreparation({ id });
      if (!result.ok) return toast(result.error);
      toast(result.toast ?? "Out of the way for a week.", { action: { label: "Undo", onClick: () => void snoozePreparation({ id, undo: true }).then(toastResult).then(() => router.refresh()) } });
      router.refresh();
    });
  const sent = () => startTransition(async () => void ((await changeStatus(id, ApplicationStatus.SENT, SentVia.PORTAL)) && router.refresh()));
  const retry = (review = false) => act(() => prepareToSend({ id, review }).then((result) => (result.ok ? { ...result, data: null } : result)));

  const openLink = (label: string, variant: "primary" | "secondary") => (
    <a href={openUrl} target="_blank" rel="noopener noreferrer" onClick={validate} className={buttonClassName(variant, "lg", "max-sm:w-full")}>
      {label} <span aria-hidden="true">↗</span>
      <span className="sr-only"> for {[item.role, item.company].filter(Boolean).join(", ")} (opens in a new tab)</span>
    </a>
  );

  return (
    <Card padding="none" className="overflow-clip">
      <article aria-labelledby={heading} className="flex min-w-0 flex-col">
        <header className="flex items-start justify-between gap-4 px-4 pt-5 pb-4 sm:px-6">
          <div className="flex min-w-0 flex-col gap-1">
            <h3 id={heading} className="font-serif text-section text-pretty break-words">
              {item.role}
            </h3>
            <p className="text-meta break-words text-muted">
              {[item.company, item.deadline ? `apply by ${formatShortCalendarDate(new Date(item.deadline))}` : "", item.fromAgent ? "found by the agent" : ""].filter(Boolean).join(" · ")}
            </p>
          </div>
          {item.odds !== null && (
            <p className="flex shrink-0 flex-col items-end">
              <span className="font-serif text-section leading-none tabular-nums">
                {item.odds}
                <span className="text-muted">/10</span>
              </span>
              <span className="text-label text-muted">{fitWords(NO_COVERAGE, item.odds)}</span>
            </p>
          )}
        </header>

        <div className="flex min-w-0 flex-col gap-5 px-4 pb-5 sm:px-6">
          {item.verdict && <p className="text-sm text-pretty break-words">{item.verdict}</p>}
          {item.closed && <Note>The employer no longer lists this posting. Open it to make sure before you spend time on it.</Note>}
          {item.error && (
            <Note>
              {item.error}{" "}
              <Button variant="text" size="sm" className="font-medium text-warning underline underline-offset-2" aria-disabled={pending || undefined} onClick={() => !pending && retry()}>
                Prepare it again
              </Button>
            </Note>
          )}
          {(item.warnings.length > 0 || item.aiInstructions.length > 0) && (
            <Part title="Good to know">
              <ul className="flex flex-col gap-1.5 text-meta">
                {/* What the posting tells AI tools to do: first, as it says something of the employer. */}
                {item.aiInstructions.length > 0 && (
                  <li className="break-words">
                    <span aria-hidden="true" className="text-warning">
                      –{" "}
                    </span>
                    {AI_INSTRUCTIONS_WARNING}
                    <span className="text-muted"> “{item.aiInstructions[0]}”</span>
                  </li>
                )}
                {item.warnings.map((warning) => (
                  <li key={warning.code} className="break-words">
                    <span aria-hidden="true" className="text-warning">
                      –{" "}
                    </span>
                    {warning.text}
                    {warning.quote && <span className="text-muted"> “{warning.quote}”</span>}
                  </li>
                ))}
              </ul>
            </Part>
          )}

          {questions.length > 0 && (
            <Part title={`Confirm before sending (${questions.length})`}>
              <div className="flex flex-col gap-3">
                {questions.map((question) => (
                  <QuestionCard key={question.id} question={question} level={5} />
                ))}
              </div>
            </Part>
          )}
          {missing.length > 0 && (
            <Part title={`Needs your answer (${missing.length})`}>
              <AnswerRows label={`Needs your answer: ${item.role}`} applicationId={id} answers={missing} asked={asked} />
            </Part>
          )}
          {toRead.length > 0 && (
            <Part title={`Read before sending (${toRead.length})`}>
              <AnswerRows label={`Read before sending: ${item.role}`} applicationId={id} answers={toRead} asked={asked} />
            </Part>
          )}
          {item.answers.length === 0 && item.formSource === "BROWSER" && !copyOnly && openUrl && (
            <p className="text-meta text-pretty text-muted">
              This form can only be read in your browser. Open it and click <strong className="font-medium text-ink">Fill with Dossier</strong> there: it drafts the answers for you to check. No bookmarklet yet? Get it in <Link href="/tools/form-filler" className="underline underline-offset-2">Form filler</Link>.
            </p>
          )}

          <div className="flex flex-col border-y border-line">
            {item.documents.length > 0 && (
              <Fold title={item.documents.length > 1 ? "Resume and cover letter" : item.documents[0].kind === "RESUME" ? "Resume" : "Cover letter"} note={review ? (review.changed > 0 ? `the review changed ${plural(review.changed, "part", "parts")}` : "reviewed") : ""}>
                {review?.summary && <p className="text-sm text-pretty break-words">{review.summary}</p>}
                {item.documents.map((document) => (
                  <div key={document.kind} className="flex flex-col gap-2.5 rounded-card border border-line-card bg-surface p-4">
                    <h4 className="text-eyebrow text-muted uppercase">{document.kind === "RESUME" ? "Resume" : "Cover letter"}</h4>
                    {document.parts.map((part, index) => (
                      <p key={index} className="text-meta leading-[1.6] break-words whitespace-pre-line">
                        {part.text}
                      </p>
                    ))}
                  </div>
                ))}
                <p className="text-meta">
                  <Link href={`/applications/${id}`} className="underline underline-offset-2">Edit them in the application</Link>
                </p>
              </Fold>
            )}
            {review && review.missed.length > 0 && (
              <Fold title="What you could add" note={String(review.missed.length)}>
                <ul className="flex flex-col gap-3">
                  {review.missed.map((missed, index) => (
                    <li key={index} className="flex flex-col gap-1 text-sm break-words">
                      <span>“{missed.quote}”</span>
                      <span className="text-meta text-muted">{missed.suggestion}</span>
                    </li>
                  ))}
                </ul>
              </Fold>
            )}
            {rest.length > 0 && (
              <Fold title="The form's other answers" note={String(rest.length)}>
                <AnswerRows label={`Other answers: ${item.role}`} applicationId={id} answers={rest} asked={asked} />
              </Fold>
            )}
            {review && review.hardQuestions.length > 0 && (
              <Fold title="Hard questions they may ask" note={String(review.hardQuestions.length)}>
                <ul className="flex flex-col gap-4">
                  {review.hardQuestions.map((hard, index) => (
                    <li key={index} className="flex flex-col gap-1 break-words">
                      <span className="text-sm font-medium">{hard.question}</span>
                      <span className="text-meta text-muted">{hard.why}</span>
                      <span className="text-sm whitespace-pre-line">{hard.answer}</span>
                      {hard.honestGap && <span className="text-label text-warning">A gap: say it as it is.</span>}
                    </li>
                  ))}
                </ul>
              </Fold>
            )}
          </div>
        </div>

        <footer className="flex flex-col gap-3 border-t border-line bg-surface px-4 py-4 sm:px-6">
          {wasOpened ? (
            <>
              <p className="text-field font-medium">Did you send it?</p>
              <div className="flex flex-wrap items-center gap-3">
                <Button size="lg" className="max-sm:w-full" aria-disabled={pending || undefined} onClick={() => !pending && sent()}>
                  Yes, I sent it
                </Button>
                {openUrl && openLink("Open the form again", "secondary")}
                <Button variant="text" size="sm" onClick={() => setAgain(true)}>
                  Not yet
                </Button>
              </div>
            </>
          ) : (
            <>
              {copyOnly && (
                <p className="text-meta text-pretty text-muted">
                  {hostOf(openUrl)} doesn&apos;t allow filling forms automatically, so here Dossier only gives you the answers to copy.
                </p>
              )}
              {doubts > 0 && (
                <p className="text-meta text-warning">
                  {plural(doubts, "thing above still needs", "things above still need")} you. You can open the form all the same.
                </p>
              )}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                {openUrl ? openLink(copyOnly ? "Open the posting" : "Open the form", "primary") : <p className="w-full text-meta text-muted">Dossier has no link to this posting. Add it in the application, or send it your own way.</p>}
                <Button variant="text" size="sm" aria-disabled={pending || undefined} onClick={() => !pending && later()}>
                  Later
                </Button>
                <Button variant="text" size="sm" aria-disabled={pending || undefined} onClick={() => !pending && (item.fromAgent ? setDropping(true) : act(() => dropPreparation({ id })))}>
                  Not this one
                </Button>
                {!item.error && (
                  <Button variant="text" size="sm" aria-disabled={pending || undefined} onClick={() => !pending && retry(true)}>
                    Review it again
                  </Button>
                )}
              </div>
              {openUrl && !copyOnly && <p className="text-label text-pretty text-muted">Opening it validates what&apos;s here. On the form, click Fill with Dossier, check everything and send it yourself.</p>}
            </>
          )}
        </footer>
      </article>
      <ConfirmDialog
        open={dropping}
        onOpenChange={setDropping}
        title="Dismiss this draft?"
        description="Its resume, cover letter and answers are deleted, and the posting won't come back. To decide another day, choose Later."
        confirmLabel="Dismiss draft"
        onConfirm={() => {
          setDropping(false);
          act(() => dropPreparation({ id }));
        }}
      />
    </Card>
  );
}

const Note = ({ children }: { children: ReactNode }) => (
  <p role="note" className="rounded-card bg-warning-surface px-4 py-3 text-meta break-words text-warning">
    {children}
  </p>
);

function Part({ title, children }: { title: string; children: ReactNode }) {
  const heading = useId();
  return (
    <section aria-labelledby={heading} className="flex min-w-0 flex-col gap-2.5">
      <h4 id={heading} className="text-eyebrow text-muted uppercase">
        {title}
      </h4>
      {children}
    </section>
  );
}

/** Something to read when wanted: a row that opens in place. */
function Fold({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <details className="group border-line not-last:border-b">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 py-2 text-sm hover:text-ink [&::-webkit-details-marker]:hidden">
        <ChevronRight size={15} aria-hidden="true" className="shrink-0 text-muted group-open:rotate-90 motion-safe:transition-transform" />
        <span className="min-w-0 font-medium">{title}</span>
        {note && <span className="ml-auto shrink-0 text-right text-meta text-muted max-sm:max-w-[45%]">{note}</span>}
      </summary>
      <div className="flex min-w-0 flex-col gap-3 pb-4">{children}</div>
    </details>
  );
}
