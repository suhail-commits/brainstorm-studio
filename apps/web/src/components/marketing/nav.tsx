"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { getWorldMode, getWorldModeOnServer, subscribeWorld } from "@/lib/landing/world-stage";

const LINKS = [
  { label: "How it works", href: "#how-it-works" },
  { label: "Example", href: "#example" },
];

/** Floating links with no navbar background, border, or shadow. */
export function Nav() {
  const mode = useSyncExternalStore(subscribeWorld, getWorldMode, getWorldModeOnServer);
  const bridging = mode === "bridge";

  return (
    <header
      inert={bridging}
      aria-hidden={bridging}
      className={`pointer-events-none fixed inset-x-0 top-0 z-50 transition-opacity duration-200 ${bridging ? "opacity-0" : "opacity-100"}`}
    >
      <nav
        aria-label="Main navigation"
        className="pointer-events-auto mx-auto flex max-w-[90rem] items-center gap-3 px-4 py-4 sm:px-6 lg:gap-9 lg:px-10 lg:py-5"
      >
        <a href="#top" className="inline-flex min-h-11 shrink-0 items-center text-[14px] font-medium tracking-tight transition-opacity hover:opacity-65 sm:text-[15px]">
          Brainstorm Studio
        </a>

        <div className="ml-auto hidden items-center gap-8 md:flex">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="inline-flex min-h-11 items-center text-[14px] text-[var(--color-ink-soft)] underline-offset-4 transition-colors hover:text-[var(--color-ink)] hover:underline"
            >
              {link.label}
            </Link>
          ))}
        </div>

        <Link
          href="/workspace"
          className="group ml-auto inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-[var(--color-rule)] px-3 text-[13px] font-medium transition-colors hover:border-[var(--color-sage)] hover:bg-[var(--color-sage-wash)] sm:px-5 sm:text-[14px] md:ml-0"
        >
          <span className="sm:hidden">Workspace</span>
          <span className="hidden sm:inline">Open workspace</span>
          <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className="size-3.5 transition-transform group-hover:translate-x-0.5">
            <path d="M3 8h10M8 3l5 5-5 5" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Link>

        <details
          className="group relative md:hidden"
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.currentTarget.open = false;
            event.currentTarget.querySelector("summary")?.focus();
          }}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
          }}
        >
          <summary className="flex min-h-11 cursor-pointer list-none items-center px-1 text-[13px] font-medium [&::-webkit-details-marker]:hidden">
            Menu
          </summary>
          <div className="absolute top-full right-0 mt-2 w-48 rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-2 shadow-lg">
            {LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="flex min-h-11 items-center rounded-lg px-3 text-[14px] text-[var(--color-ink-soft)] hover:bg-[var(--color-sage-wash)] hover:text-[var(--color-ink)]"
                onClick={(event) => event.currentTarget.closest("details")?.removeAttribute("open")}
              >
                {link.label}
              </Link>
            ))}
          </div>
        </details>
      </nav>
    </header>
  );
}
