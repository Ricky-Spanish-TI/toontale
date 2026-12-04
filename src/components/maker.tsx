"use client";

import { Mic, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { useSetup } from "@/components/gate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ASPECTS, STYLES } from "@/lib/styles";
import {
  MAX_IDEA,
  MAX_NARRATION,
  MAX_SCENES,
  MAX_TITLE,
  MAX_VISUAL,
  type AspectId,
  type Scene,
  type Storyboard,
  type StyleId,
} from "@/lib/types";

const DRAFT_KEY = "toontale-draft";
const draftListeners = new Set<() => void>();
let cachedDraftRaw: string | null | undefined;
let cachedDraft: Draft | null = null;

function publishDraft() {
  draftListeners.forEach((listener) => listener());
}

function subscribeDraft(listener: () => void) {
  draftListeners.add(listener);
  return () => draftListeners.delete(listener);
}

function readDraft(): Draft | null {
  const raw = sessionStorage.getItem(DRAFT_KEY);
  if (raw === cachedDraftRaw) return cachedDraft;
  cachedDraftRaw = raw;
  if (!raw) {
    cachedDraft = null;
    return null;
  }
  try {
    const draft = JSON.parse(raw) as Draft;
    cachedDraft = draft?.storyboard?.scenes?.length ? draft : null;
  } catch {
    cachedDraft = null;
  }
  return cachedDraft;
}

function saveDraft(draft: Draft) {
  sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  cachedDraftRaw = undefined;
  publishDraft();
}

function clearDraft() {
  sessionStorage.removeItem(DRAFT_KEY);
  cachedDraftRaw = null;
  cachedDraft = null;
  publishDraft();
}

const EXAMPLES = [
  "A short cartoon about why Table Mountain is flat, for a child",
  "A funny cartoon of a dassie in a yellow scarf who wants to see the sea",
  "Explain load shedding gently, as a cartoon for kids",
];

type DraftScene = Scene & { key: string };
type Step = "tell" | "writing" | "edit";
type Draft = {
  idea: string;
  style: StyleId;
  aspect: AspectId;
  storyboard: Storyboard;
};

export function Maker() {
  const setup = useSetup();
  const router = useRouter();
  const [step, setStep] = useState<Step>("tell");
  const [idea, setIdea] = useState("");
  const [style, setStyle] = useState<StyleId>("storybook");
  const [aspect, setAspect] = useState<AspectId>("9:16");
  const [storyboard, setStoryboard] = useState<Storyboard | null>(null);
  const [scenes, setScenes] = useState<DraftScene[]>([]);
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const saved = useSyncExternalStore(subscribeDraft, readDraft, () => null);

  function remember(next: Storyboard, nextIdea = idea) {
    const draft: Draft = { idea: nextIdea, style: next.style, aspect: next.aspect, storyboard: next };
    saveDraft(draft);
  }

  function applyStoryboard(next: Storyboard, nextIdea = idea) {
    setStoryboard(next);
    setTitle(next.title);
    setStyle(next.style);
    setAspect(next.aspect);
    setScenes(next.scenes.map((scene) => ({ ...scene, key: crypto.randomUUID() })));
    remember(next, nextIdea);
  }

  async function writeStory(event: FormEvent) {
    event.preventDefault();
    if (!setup.ready) return;
    setError("");
    setBusy(true);
    setStep("writing");
    try {
      const response = await fetch("/api/storyboard", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idea, style, aspect }),
      });
      const data = (await response.json()) as { error?: string; storyboard?: Storyboard };
      if (!response.ok || !data.storyboard) {
        setError(data.error || "The story writer hit a snag. Try again.");
        setStep("tell");
        return;
      }
      applyStoryboard(data.storyboard);
      setStep("edit");
    } catch {
      setError("I couldn't reach the app. Check the internet and try again.");
      setStep("tell");
    } finally {
      setBusy(false);
    }
  }

  function currentBoard(): Storyboard | null {
    if (!storyboard) return null;
    return {
      ...storyboard,
      title: title.trim() || "My cartoon",
      style,
      aspect,
      scenes: scenes.map(({ narration, visual }) => ({
        narration: narration.trim(),
        visual: visual.trim(),
      })),
    };
  }

  async function makeVideo() {
    const board = currentBoard();
    if (!board) return;
    if (board.scenes.some((scene) => !scene.narration || !scene.visual)) {
      setError("Fill in every picture and every spoken line, or remove the empty one.");
      return;
    }
    setError("");
    setBusy(true);
    remember(board);
    try {
      const response = await fetch("/api/jobs", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idea, storyboard: board }),
      });
      const data = (await response.json()) as { error?: string; job?: { id: string } };
      if (!response.ok || !data.job) {
        setError(data.error || "The video couldn't be started.");
        return;
      }
      router.push(`/film/${data.job.id}`);
    } catch {
      setError("I couldn't reach the app. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function updateScene(key: string, patch: Partial<Scene>) {
    setScenes((current) =>
      current.map((scene) => (scene.key === key ? { ...scene, ...patch } : scene)),
    );
  }

  const minutes = Math.max(1, Math.round(((Math.max(scenes.length, 1) - 1) * 46 + scenes.length * 15 + 20) / 60));
  const incomplete = scenes.some((scene) => !scene.narration.trim() || !scene.visual.trim());

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-5 px-4 py-5 pb-36">
      <div>
        <p className="text-base font-extrabold uppercase tracking-wide text-leaf">A short cartoon</p>
        <h1 className="font-display text-4xl leading-tight">Tell a story. Get a film you can send.</h1>
      </div>

      {!setup.ready ? <KeyNotice /> : null}
      {error ? (
        <p className="rounded-2xl border-2 border-danger bg-card p-4 text-lg" role="alert">
          {error}
        </p>
      ) : null}

      {step === "tell" && saved ? (
        <section className="rounded-3xl border-2 border-ink bg-sun p-4 shadow-[4px_4px_0_#241910]">
          <h2 className="font-display text-2xl">You already have a story</h2>
          <p className="mt-1 text-lg">{saved.storyboard.title}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button
              type="button"
              onClick={() => {
                setIdea(saved.idea);
                applyStoryboard(saved.storyboard, saved.idea);
                setStep("edit");
              }}
            >
              Continue
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                clearDraft();
              }}
            >
              Start fresh
            </Button>
          </div>
        </section>
      ) : null}

      {step !== "edit" ? (
        <form onSubmit={writeStory} className="grid gap-4">
          <label className="grid gap-2 text-lg font-extrabold" htmlFor="idea">
            What should the cartoon be about?
            <Textarea
              id="idea"
              value={idea}
              maxLength={MAX_IDEA}
              placeholder="A short cartoon about a dassie who wants to see the sea"
              onChange={(event) => setIdea(event.target.value)}
            />
          </label>
          <SpeakButton
            onText={(text) => {
              setIdea(text.slice(0, MAX_IDEA));
            }}
          />
          <div className="flex flex-wrap gap-2">
            {EXAMPLES.map((example) => (
              <button
                key={example}
                type="button"
                className="rounded-full border-2 border-ink bg-card px-4 py-2 text-left text-base font-bold"
                onClick={() => setIdea(example)}
              >
                {example}
              </button>
            ))}
          </div>
          <ChoiceRow
            legend="Look"
            value={style}
            options={STYLES}
            onChange={(value) => setStyle(value as StyleId)}
          />
          <ChoiceRow
            legend="Shape"
            value={aspect}
            options={ASPECTS}
            onChange={(value) => setAspect(value as AspectId)}
          />
        </form>
      ) : null}

      {step === "writing" ? (
        <p className="rounded-3xl border-2 border-ink bg-card p-5 text-lg shadow-[4px_4px_0_#241910]" role="status">
          <span className="block font-display text-3xl">Looking things up…</span>
          This can take half a minute. I am checking anything in your idea that needs a fact.
        </p>
      ) : null}

      {step === "edit" && storyboard ? (
        <div className="grid gap-4">
          <section className="rounded-3xl border-2 border-ink bg-sun p-4 shadow-[4px_4px_0_#241910]">
            <h2 className="font-display text-2xl">
              {storyboard.researchVia === "none" ? "Checking the facts" : "What I looked up"}
            </h2>
            <p className="mt-2 text-lg leading-relaxed">{storyboard.researchSummary}</p>
            {storyboard.researchVia === "google" ? (
              <p className="mt-2 text-base font-bold">I used Google Search.</p>
            ) : null}
            {storyboard.researchVia === "wikipedia" ? (
              <p className="mt-2 text-base font-bold">
                I used Wikipedia. Google Search is not included on this free key, so the encyclopedia is the backup. Still free.
              </p>
            ) : null}
            {storyboard.searchQueries.length ? (
              <p className="mt-2 text-base">Searched for: {storyboard.searchQueries.join(", ")}.</p>
            ) : null}
            {storyboard.sources.length ? (
              <ul className="mt-3 grid gap-2">
                {storyboard.sources.map((source) => (
                  <li key={source.url}>
                    <a
                      className="block rounded-2xl border-2 border-ink bg-card px-4 py-3 text-lg font-extrabold underline"
                      href={source.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {source.title}
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>

          <label className="grid gap-2 text-lg font-extrabold" htmlFor="title">
            Title
            <Input
              id="title"
              value={title}
              maxLength={MAX_TITLE}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>

          <ChoiceRow legend="Look" value={style} options={STYLES} onChange={(value) => setStyle(value as StyleId)} />
          <ChoiceRow
            legend="Shape"
            value={aspect}
            options={ASPECTS}
            onChange={(value) => setAspect(value as AspectId)}
          />

          <p className="text-lg">
            You can change any words before I make the pictures. What we hear is also the words on the screen. Each picture is drawn on its own, so a character may not match exactly.
          </p>

          {scenes.map((scene, index) => (
            <section key={scene.key} className="rounded-3xl border-2 border-ink bg-card p-4 shadow-[4px_4px_0_#241910]">
              <h2 className="font-display text-2xl">Picture {index + 1}</h2>
              <label className="mt-3 grid gap-2 text-base font-extrabold" htmlFor={`see-${scene.key}`}>
                What we see
                <Textarea
                  id={`see-${scene.key}`}
                  value={scene.visual}
                  maxLength={MAX_VISUAL}
                  onChange={(event) => updateScene(scene.key, { visual: event.target.value })}
                />
              </label>
              <label className="mt-3 grid gap-2 text-base font-extrabold" htmlFor={`hear-${scene.key}`}>
                What we hear
                <Textarea
                  id={`hear-${scene.key}`}
                  className="min-h-24"
                  value={scene.narration}
                  maxLength={MAX_NARRATION}
                  onChange={(event) => updateScene(scene.key, { narration: event.target.value })}
                />
              </label>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={index === 0}
                  onClick={() =>
                    setScenes((current) => {
                      const next = [...current];
                      const [item] = next.splice(index, 1);
                      next.splice(index - 1, 0, item);
                      return next;
                    })
                  }
                >
                  Up
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={index === scenes.length - 1}
                  onClick={() =>
                    setScenes((current) => {
                      const next = [...current];
                      const [item] = next.splice(index, 1);
                      next.splice(index + 1, 0, item);
                      return next;
                    })
                  }
                >
                  Down
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={scenes.length === 1}
                  onClick={() => setScenes((current) => current.filter((item) => item.key !== scene.key))}
                >
                  <Trash2 aria-hidden />
                  Remove
                </Button>
              </div>
            </section>
          ))}

          <Button
            type="button"
            variant="outline"
            disabled={scenes.length >= MAX_SCENES}
            onClick={() =>
              setScenes((current) => [
                ...current,
                { key: crypto.randomUUID(), narration: "", visual: "" },
              ])
            }
          >
            <Plus aria-hidden />
            Add a picture
          </Button>
          {scenes.length >= MAX_SCENES ? (
            <p className="text-base">Five pictures is the most, so the film stays short.</p>
          ) : (
            <p className="text-base">Each extra picture adds about a minute.</p>
          )}

          {scenes.length > 0 ? (
            <p className="text-lg">
              About {minutes} {minutes === 1 ? "minute" : "minutes"}. It is free. The picture drawer pauses between pictures.
            </p>
          ) : (
            <p className="text-lg">This idea did not become a story. Try saying it a different way.</p>
          )}

          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setStep("tell");
              setError("");
            }}
          >
            Change the idea
          </Button>
        </div>
      ) : null}

      <div
        className="fixed inset-x-0 bottom-0 z-20 border-t-2 border-ink bg-paper px-4 pt-3"
        style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}
      >
        <div className="mx-auto max-w-lg">
          {step === "edit" ? (
            <Button
              type="button"
              size="lg"
              className="w-full"
              disabled={busy || scenes.length === 0 || incomplete}
              onClick={() => void makeVideo()}
            >
              {busy ? "Starting…" : "Make the video"}
            </Button>
          ) : (
            <Button
              type="button"
              size="lg"
              className="w-full"
              disabled={!setup.ready || busy || idea.trim().length < 8 || step === "writing"}
              onClick={() => {
                const form = document.getElementById("idea")?.closest("form");
                form?.requestSubmit();
              }}
            >
              {!setup.ready ? "Add the free key first" : step === "writing" ? "Looking things up…" : "Make the storyboard"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function KeyNotice() {
  return (
    <section className="rounded-3xl border-2 border-ink bg-card p-4 shadow-[4px_4px_0_#241910]">
      <h2 className="font-display text-2xl">The story writer is switched off</h2>
      <p className="mt-2 text-lg leading-relaxed">
        This app needs one free Google key before it can write the cartoon. Pictures, the voice, and the film are already free. Nobody has to pay.
      </p>
      <p className="mt-2 text-lg leading-relaxed">
        Ask the person who set up the app to add a free Gemini key.
      </p>
      <details className="mt-3 text-lg">
        <summary className="cursor-pointer font-extrabold">How to get the free key</summary>
        <ol className="mt-2 list-decimal space-y-2 pl-5">
          <li>
            Open{" "}
            <a className="font-extrabold underline" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
              Google AI Studio
            </a>{" "}
            and sign in.
          </li>
          <li>Create an API key. If it asks for a card or billing, stop. You do not need to pay.</li>
          <li>
            On the computer that runs this app, put the key in a file named <span className="font-extrabold">.env.local</span> like this: GEMINI_API_KEY=your-key-here
          </li>
          <li>Stop the app and start it again.</li>
        </ol>
      </details>
    </section>
  );
}

function ChoiceRow({
  legend,
  value,
  options,
  onChange,
}: {
  legend: string;
  value: string;
  options: { id: string; label: string; hint: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <fieldset className="grid gap-2">
      <legend className="text-lg font-extrabold">{legend}</legend>
      <div className={`grid gap-2 ${options.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
        {options.map((option) => {
          const selected = option.id === value;
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={selected}
              className={`min-h-16 rounded-2xl border-2 border-ink px-2 py-2 text-center ${selected ? "bg-leaf text-white" : "bg-card"}`}
              onClick={() => onChange(option.id)}
            >
              <span className="block text-base font-extrabold">{option.label}</span>
              <span className={`block text-sm ${selected ? "text-white" : "text-muted"}`}>{option.hint}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

type SpeechResult = { isFinal: boolean; 0: { transcript: string } };
type SpeechEvent = { results: ArrayLike<SpeechResult> };
type SpeechRec = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type SpeechCtor = new () => SpeechRec;

function subscribeSpeech() {
  return () => {};
}

function speechSupported() {
  const root = window as Window & {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return Boolean(root.SpeechRecognition || root.webkitSpeechRecognition);
}

function SpeakButton({ onText }: { onText: (text: string) => void }) {
  const supported = useSyncExternalStore(subscribeSpeech, speechSupported, () => false);
  const [listening, setListening] = useState(false);
  const [hint, setHint] = useState("");
  const recRef = useRef<SpeechRec | null>(null);

  function toggle() {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    const root = window as Window & {
      SpeechRecognition?: SpeechCtor;
      webkitSpeechRecognition?: SpeechCtor;
    };
    const Ctor = root.SpeechRecognition || root.webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = "en-ZA";
    rec.interimResults = true;
    rec.continuous = true;
    rec.onresult = (event) => {
      let text = "";
      for (let index = 0; index < event.results.length; index += 1) {
        text += `${event.results[index][0].transcript} `;
      }
      onText(text.trim());
    };
    rec.onerror = (event) => {
      if (event.error === "not-allowed") {
        setHint("The phone blocked the microphone. You can type the story instead.");
      } else if (event.error !== "aborted" && event.error !== "no-speech") {
        setHint("Speaking didn't work. You can type the story instead.");
      }
      setListening(false);
    };
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setHint("");
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
      setHint("Speaking didn't start. You can type the story instead.");
    }
  }

  if (!supported) {
    return (
      <p className="text-base text-muted">
        Speaking works in Chrome on a phone. You can type the story here.
      </p>
    );
  }

  return (
    <div className="grid gap-2">
      <Button type="button" variant={listening ? "secondary" : "outline"} onClick={toggle}>
        <Mic aria-hidden />
        {listening ? "Listening… tap to stop" : "Speak instead"}
      </Button>
      {hint ? <p className="text-base">{hint}</p> : null}
    </div>
  );
}
