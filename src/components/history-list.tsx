"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { PublicJob } from "@/lib/types";

const LABEL: Record<PublicJob["status"], string> = {
  queued: "Waiting",
  running: "Making it",
  done: "Ready",
  error: "Didn't finish",
};

export function HistoryList() {
  const [jobs, setJobs] = useState<PublicJob[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let stop = false;
    async function load() {
      try {
        const response = await fetch("/api/jobs", { cache: "no-store" });
        const data = (await response.json()) as { jobs?: PublicJob[]; error?: string };
        if (!response.ok || !data.jobs) {
          if (!stop) setError(data.error || "The list didn't load.");
          return;
        }
        if (!stop) setJobs(data.jobs);
      } catch {
        if (!stop) setError("The app didn't answer.");
      }
    }
    const start = window.setTimeout(() => void load(), 0);
    const timer = window.setInterval(() => void load(), 4000);
    return () => {
      stop = true;
      window.clearTimeout(start);
      window.clearInterval(timer);
    };
  }, []);

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-4 px-4 py-5">
      <h1 className="font-display text-4xl">My videos</h1>
      {error ? (
        <p className="rounded-2xl border-2 border-danger bg-card p-4 text-lg" role="alert">
          {error}
        </p>
      ) : null}
      {jobs && jobs.length === 0 ? (
        <section className="rounded-3xl border-2 border-ink bg-card p-4 shadow-[4px_4px_0_#241910]">
          <p className="text-lg">No cartoons yet. Tell a story and your films will show up here.</p>
          <Button asChild className="mt-4">
            <Link href="/">Tell a story</Link>
          </Button>
        </section>
      ) : null}
      {jobs === null && !error ? <p className="text-lg">Loading your videos…</p> : null}
      <ul className="grid gap-3">
        {(jobs ?? []).map((job) => (
          <li key={job.id}>
            <Link
              href={`/film/${job.id}`}
              className="flex min-h-20 items-center gap-3 rounded-3xl border-2 border-ink bg-card p-3 shadow-[4px_4px_0_#241910]"
            >
              <span
                className="h-20 w-16 shrink-0 rounded-2xl border-2 border-ink bg-sun bg-cover bg-center"
                style={
                  job.hasPoster
                    ? { backgroundImage: `url(/api/videos/${job.id}?poster=1)` }
                    : undefined
                }
                aria-hidden
              />
              <span className="min-w-0">
                <span className="block truncate font-display text-2xl">{job.storyboard.title}</span>
                <span className="block text-base text-muted">
                  {LABEL[job.status]} · {when(job.createdAt)}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function when(iso: string) {
  return new Date(iso).toLocaleString("en-ZA", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}
