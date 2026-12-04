import { mkdir, readFile, rename, rm, stat, writeFile } from "fs/promises";
import path from "path";
import type { PublicJob, Storyboard } from "@/lib/types";

export type JobRecord = {
  id: string;
  createdAt: string;
  updatedAt: string;
  idea: string;
  storyboard: Storyboard;
  status: PublicJob["status"];
  stage: PublicJob["stage"];
  phase: string;
  progress: number;
  error?: string;
  voiceLabel?: string;
};

type State = {
  heartbeat: number;
  jobs: JobRecord[];
};

const MAX_STORED = 3;

function rootDir() {
  return process.env.TOONTALE_DATA_DIR || "/tmp/toontale";
}

function stateFile() {
  return path.join(rootDir(), "jobs.json");
}

export function videoPath(id: string) {
  return path.join(rootDir(), "videos", `${id}.mp4`);
}

export function posterPath(id: string) {
  return path.join(rootDir(), "posters", `${id}.jpg`);
}

export function workPath(id: string) {
  return path.join(rootDir(), "work", id);
}

type Flag = { running: boolean };

function flag(): Flag {
  const root = globalThis as { toontaleRunner?: Flag };
  if (!root.toontaleRunner) root.toontaleRunner = { running: false };
  return root.toontaleRunner;
}

export function isRunnerActive() {
  return flag().running;
}

export function setRunnerActive(running: boolean) {
  flag().running = running;
}

let writeChain: Promise<unknown> = Promise.resolve();

async function ensureRoot() {
  await mkdir(rootDir(), { recursive: true });
}

async function readState(): Promise<State> {
  try {
    const raw = await readFile(stateFile(), "utf8");
    const parsed = JSON.parse(raw) as State;
    if (!parsed || !Array.isArray(parsed.jobs)) return { heartbeat: 0, jobs: [] };
    return parsed;
  } catch {
    return { heartbeat: 0, jobs: [] };
  }
}

function update(change: (state: State) => void) {
  const run = writeChain.then(async () => {
    await ensureRoot();
    const state = await readState();
    change(state);
    const tmp = `${stateFile()}.tmp`;
    await writeFile(tmp, JSON.stringify(state));
    await rename(tmp, stateFile());
  });
  writeChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function exists(file: string) {
  try {
    const info = await stat(file);
    return info.size > 0;
  } catch {
    return false;
  }
}

export async function toPublic(job: JobRecord): Promise<PublicJob> {
  return {
    id: job.id,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    idea: job.idea,
    storyboard: job.storyboard,
    status: job.status,
    stage: job.stage,
    phase: job.phase,
    progress: job.progress,
    error: job.error,
    voiceLabel: job.voiceLabel,
    hasVideo: job.status === "done" && (await exists(videoPath(job.id))),
    hasPoster: await exists(posterPath(job.id)),
  };
}

export async function listJobs() {
  await recoverCrashed();
  const state = await readState();
  const jobs = await Promise.all(
    [...state.jobs]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((job) => toPublic(job)),
  );
  return jobs;
}

export async function getJob(id: string) {
  await recoverCrashed();
  const state = await readState();
  const job = state.jobs.find((item) => item.id === id);
  if (!job) return null;
  return toPublic(job);
}

export async function getRecord(id: string) {
  const state = await readState();
  return state.jobs.find((item) => item.id === id) ?? null;
}

export async function createJob(idea: string, storyboard: Storyboard) {
  let created: JobRecord | null = null;
  let blocked = false;
  await update((state) => {
    if (state.jobs.some((job) => job.status === "queued" || job.status === "running")) {
      blocked = true;
      return;
    }
    const now = new Date().toISOString();
    created = {
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
      idea,
      storyboard,
      status: "queued",
      stage: "queued",
      phase: "Waiting to start.",
      progress: 0,
    };
    state.jobs.push(created);
    prune(state);
  });
  if (blocked || !created) {
    throw new Error("A video is already being made. Open My videos to watch how it's going.");
  }
  return toPublic(created);
}

export async function retryJob(id: string) {
  let found = false;
  let blocked = false;
  let queued = false;
  await update((state) => {
    const job = state.jobs.find((item) => item.id === id);
    if (!job) return;
    found = true;
    if (job.status !== "error" && job.status !== "done") return;
    const busy = state.jobs.some(
      (item) => item.id !== id && (item.status === "queued" || item.status === "running"),
    );
    if (busy) {
      blocked = true;
      return;
    }
    job.status = "queued";
    job.stage = "queued";
    job.phase = "Waiting to start.";
    job.progress = 0;
    job.error = undefined;
    job.updatedAt = new Date().toISOString();
    queued = true;
  });
  if (!found) return null;
  if (blocked) {
    throw new Error("A video is already being made. Open My videos to watch how it's going.");
  }
  const job = await getJob(id);
  return job ? { job, queued } : null;
}

export async function hasQueued() {
  const state = await readState();
  return state.jobs.some((job) => job.status === "queued");
}

export async function deleteJob(id: string) {
  await update((state) => {
    state.jobs = state.jobs.filter((job) => job.id !== id);
  });
  await rm(workPath(id), { recursive: true, force: true });
  await rm(videoPath(id), { force: true });
  await rm(posterPath(id), { force: true });
}

export async function patchJob(
  id: string,
  patch: Partial<Pick<JobRecord, "status" | "stage" | "phase" | "progress" | "error" | "voiceLabel">>,
) {
  await update((state) => {
    const job = state.jobs.find((item) => item.id === id);
    if (!job) return;
    Object.assign(job, patch);
    job.updatedAt = new Date().toISOString();
    state.heartbeat = Date.now();
  });
}

export async function claimNext() {
  let id: string | null = null;
  await update((state) => {
    const job = state.jobs.find((item) => item.status === "queued");
    if (!job) return;
    job.status = "running";
    job.stage = "pictures";
    job.phase = "Starting…";
    job.progress = 2;
    job.error = undefined;
    job.updatedAt = new Date().toISOString();
    state.heartbeat = Date.now();
    id = job.id;
  });
  return id;
}

export async function beat() {
  await update((state) => {
    state.heartbeat = Date.now();
  });
}

export async function recoverCrashed() {
  if (isRunnerActive()) return;
  const snapshot = await readState();
  if (Date.now() - snapshot.heartbeat < 20_000) return;
  if (!snapshot.jobs.some((job) => job.status === "running")) return;
  await update((state) => {
    if (isRunnerActive()) return;
    if (Date.now() - state.heartbeat < 20_000) return;
    for (const job of state.jobs) {
      if (job.status !== "running") continue;
      job.status = "error";
      job.phase = "Stopped";
      job.error =
        "The app restarted while making this video. Tap Try again. It is still free.";
      job.updatedAt = new Date().toISOString();
    }
  });
}

function prune(state: State) {
  const finished = state.jobs
    .filter((job) => job.status === "done" || job.status === "error")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  while (state.jobs.length > MAX_STORED && finished.length) {
    const oldest = finished.shift();
    if (!oldest) break;
    state.jobs = state.jobs.filter((job) => job.id !== oldest.id);
    void rm(videoPath(oldest.id), { force: true });
    void rm(posterPath(oldest.id), { force: true });
    void rm(workPath(oldest.id), { recursive: true, force: true });
  }
}
