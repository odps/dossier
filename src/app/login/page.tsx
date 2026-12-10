import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { BrandMark } from "@/components/brand-mark";
import { safeNextPath } from "@/lib/auth/next-path";
import { getSession } from "@/lib/auth/session";
import { isDesktopApp } from "@/lib/desktop";
import { isDesktopClient } from "@/lib/desktop-client";

import { DesktopBrowserWait } from "./desktop-browser-wait";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

/** Password-only sign-in, outside the app shell (PRD AUTH-1, AUTH-8). */
export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getSession()) redirect("/");
  const { next, link } = await searchParams;
  // On this computer, in the desktop app, there's no password: the app signs a browser in (#365).
  const desktop = isDesktopApp();

  return (
    // The form on the panel's colour; on a wide screen, an editorial panel on the right.
    <main className="grid min-h-dvh bg-surface min-[960px]:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex items-center justify-center px-6 pt-[calc(var(--safe-top)+48px)] pb-[calc(var(--safe-bottom)+48px)] sm:px-8">
      <div className="flex w-full max-w-[400px] flex-col gap-8 motion-safe:animate-rise-in">
        <div className="flex flex-col items-start gap-2">
          <BrandMark className="size-10" />
          <div className="flex flex-col">
            <div className="font-serif text-[30px] font-medium tracking-[-0.01em]">Dossier</div>
            <div className="text-sm text-muted">Your job search, on your server</div>
          </div>
        </div>
        {desktop ? (
          <DesktopBrowserWait next={safeNextPath(typeof next === "string" ? next : null)} expired={link === "expired"} />
        ) : (
          <>
            <LoginForm next={typeof next === "string" ? next : undefined} keepsSession={isDesktopClient((await headers()).get("user-agent"))} />
            <p className="text-meta leading-[1.6] text-pretty text-muted">
              Your password is set on the server, as a hash in{" "}
              <code className="font-mono text-label">DOSSIER_PASSWORD</code>. Forgot it? Make a new hash with{" "}
              <code className="font-mono text-label">hash-password</code> and restart.
            </p>
          </>
        )}
      </div>
      </div>
      {/* Decorative: what Dossier is about, set like a magazine's cover, with an application's way from draft to offer. */}
      <div aria-hidden="true" className="relative m-3 hidden overflow-hidden rounded-[28px] bg-paper min-[960px]:flex min-[960px]:flex-col min-[960px]:justify-between min-[960px]:p-14">
        <div className="pointer-events-none absolute -top-40 -right-40 size-[520px] rounded-full bg-accent/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-48 -left-24 size-[420px] rounded-full bg-status-offer/15 blur-3xl" />
        <p className="relative text-eyebrow text-muted uppercase">Self-hosted · open source · yours</p>
        <p className="relative max-w-[12ch] font-serif text-[clamp(48px,4.6vw,76px)] leading-[0.98] tracking-[-0.035em] text-balance">
          Every application, <em className="text-accent-text italic">in one place.</em>
        </p>
        <ol className="relative flex flex-wrap gap-2">
          {(["draft", "sent", "screening", "interview", "offer"] as const).map((stage, index) => (
            <li
              key={stage}
              style={{ animationDelay: `${300 + index * 90}ms` }}
              className="flex items-center gap-2 rounded-full border border-line-card bg-card px-3.5 py-2 text-control capitalize shadow-card motion-safe:animate-rise-in"
            >
              <span className="size-2 rounded-full" style={{ background: `var(--color-status-${stage})` }} />
              {stage}
            </li>
          ))}
        </ol>
      </div>
    </main>
  );
}
