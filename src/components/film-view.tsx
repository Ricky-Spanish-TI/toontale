"use client";

import { Download, Share2 } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { PublicJob, Stage } from "@/lib/types";

const STEPS: { id: Stage; label: string }[] = [
  { id: "pictures", label: "Pictures" },
  { id: "voice", label: "Voice" },
  { id: "movement", label: "Movement" },
  { id: "stitch", label: "Film" },
];

export function FilmView() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params.id;
  const [job, setJob] = useState<PublicJob | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState("");
  const [shareError, setShareError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    let stop = false;
    let timer = 0;

    async function tick() {
      try {
        const response = await fetch(`/api/jobs/${id}`, { cache: "no-store" });
        if (response.status === 404) {
          if (!stop) setMissing(true);
          return;
        }
        const data = (await response.json()) as { job?: PublicJob; error?: string };
        if (!response.ok || !data.job) {
          if (!stop) setError(data.error || "The film page didn't load.");
          return;
        }
        if (stop) return;
        setJob(data.job);
        if (data.job.status === "queued" || data.job.status === "running") {
          timer = window.setTimeout(() => void tick(), 1500);
        }
      } catch {
        if (!stop) setError("The app didn't answer. Check the connection.");
      }
    }

    const start = window.setTimeout(() => void tick(), 0);
    return () => {
      stop = true;
      window.clearTimeout(start);
      window.clearTimeout(timer);
    };
  }, [id, job?.status]);

  async function retry() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/jobs/${id}`, { method: "POST" });
      const data = (await response.json()) as { job?: PublicJob; error?: string };
      if (!response.ok || !data.job) {
        setError(data.error || "Try again in a moment.");
        return;
      }
      setJob(data.job);
    } catch {
      setError("The app didn't answer. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm("Remove this cartoon from the app?")) return;
    await fetch(`/api/jobs/${id}`, { method: "DELETE" });
    router.push("/history");
  }

  async function share() {
    if (!job) return;
    setShareError("");
    const filename = `ToonTale - ${job.storyboard.title.replace(/[^\w\s-]+/g, "").trim() || "cartoon"}.mp4`;
    try {
      const response = await fetch(`/api/videos/${job.id}?download=1`, { cache: "no-store" });
      if (!response.ok) throw new Error("save");
      const blob = await response.blob();
      const file = new File([blob], filename, { type: "video/mp4" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: job.storyboard.title });
        return;
      }
      if (navigator.share) {
        await navigator.share({
          title: job.storyboard.title,
          text: "A cartoon I made",
          url: window.location.href,
        });
        return;
      }
      setShareError("Sharing isn't on this browser. Use Save video.");
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === "AbortError") return;
      setShareError("Sharing didn't open. Use Save video instead.");
    }
  }

  if (missing) {
    return (
      <div className="mx-auto max-w-lg px-4 py-8">
        <h1 className="font-display text-4xl">That film is not here</h1>
        <p className="mt-2 text-lg">It may have been removed.</p>
        <Button asChild className="mt-4">
          <Link href="/">Tell a new story</Link>
        </Button>
      </div>
    );
  }

  if (!job) {
    return <p className="mx-auto max-w-lg px-4 py-8 text-lg">{error || "Opening the film…"}</p>;
  }

  const working = job.status === "queued" || job.status === "running";
  const order = ["queued", "pictures", "voice", "movement", "stitch", "done"];
  const place = order.indexOf(job.stage);

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-4 px-4 py-5 pb-10">
      <p className="text-base font-extrabold uppercase tracking-wide text-leaf">Your cartoon</p>
      <h1 className="font-display text-4xl leading-tight">{job.storyboard.title}</h1>

      {working ? (
        <section className="rounded-3xl border-2 border-ink bg-card p-4 shadow-[4px_4px_0_#241910]" role="status">
          <p className="font-display text-3xl leading-tight">{job.phase}</p>
          <div className="mt-4">
            <Progress value={job.progress} />
          </div>
          <ol className="mt-4 grid gap-2">
            {STEPS.map((step) => {
              const index = order.indexOf(step.id);
              const state = job.stage === "done" || place > index ? "Done" : place === index ? "Now" : "Waiting";
              return (
                <li key={step.id} className="flex items-center justify-between text-lg">
                  <span className="font-extrabold">{step.label}</span>
                  <span className={state === "Now" ? "font-extrabold text-leaf" : "text-muted"}>{state}</span>
                </li>
              );
            })}
          </ol>
          <p className="mt-3 text-base text-muted">You can leave this page. The film keeps going. Find it in My videos.</p>
        </section>
      ) : null}

      {job.status === "error" ? (
        <section className="rounded-3xl border-2 border-danger bg-card p-4" role="alert">
          <h2 className="font-display text-2xl">This one did not finish</h2>
          <p className="mt-2 text-lg">{job.error || job.phase}</p>
          <Button type="button" className="mt-4 w-full" size="lg" disabled={busy} onClick={() => void retry()}>
            {busy ? "Starting…" : "Try again"}
          </Button>
        </section>
      ) : null}

      {job.status === "done" && job.hasVideo ? (
        <>
          <video
            key={job.updatedAt}
            className="w-full rounded-3xl border-2 border-ink bg-black"
            controls
            playsInline
            preload="metadata"
            poster={job.hasPoster ? `/api/videos/${job.id}?poster=1` : undefined}
            src={`/api/videos/${job.id}?v=${encodeURIComponent(job.updatedAt)}`}
          />
          <p className="text-base">
            Voice: {job.voiceLabel || "a computer voice"}. It is a computer voice, not a person.
          </p>
          <p className="text-base">
            Save the video to your phone. If this app restarts, the copy here can disappear.
          </p>
          <div className="grid gap-2">
            <Button asChild size="lg">
              <a href={`/api/videos/${job.id}?download=1`} download>
                <Download aria-hidden />
                Save video
              </a>
            </Button>
            <Button type="button" size="lg" variant="secondary" onClick={() => void share()}>
              <Share2 aria-hidden />
              Share
            </Button>
          </div>
          <p className="text-base text-muted">On a phone, Share is the easy way to send it on WhatsApp.</p>
          {shareError ? <p className="text-lg">{shareError}</p> : null}
        </>
      ) : null}

      {job.status === "done" && !job.hasVideo ? (
        <p className="rounded-2xl border-2 border-danger bg-card p-4 text-lg" role="alert">
          The video file is gone. Free hosts sometimes clear files. Tap Try again to make it once more.
        </p>
      ) : null}
      {job.status === "done" && !job.hasVideo ? (
        <Button type="button" size="lg" disabled={busy} onClick={() => void retry()}>
          Try again
        </Button>
      ) : null}

      {error ? (
        <p className="text-lg" role="alert">
          {error}
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-2">
        <Button asChild variant="outline">
          <Link href="/">New story</Link>
        </Button>
        <Button type="button" variant="outline" onClick={() => void remove()}>
          Remove
        </Button>
      </div>
    </div>
  );
}
