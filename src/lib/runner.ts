import { rm } from "fs/promises";
import {
  beat,
  claimNext,
  getRecord,
  hasQueued,
  isRunnerActive,
  patchJob,
  posterPath,
  setRunnerActive,
  videoPath,
  workPath,
} from "@/lib/jobs";
import { renderFilm } from "@/lib/render";

export function kick() {
  if (isRunnerActive()) return;
  setRunnerActive(true);
  void loop();
}

async function loop() {
  const timer = setInterval(() => {
    void beat();
  }, 2000);
  try {
    for (;;) {
      const id = await claimNext();
      if (!id) break;
      try {
        await processJob(id);
      } catch (error) {
        const record = await getRecord(id);
        if (!record) continue;
        const message =
          error instanceof Error && error.message === "CANCELLED"
            ? ""
            : error instanceof Error
              ? error.message
              : "Something went wrong.";
        if (!message) continue;
        await patchJob(id, {
          status: "error",
          phase: "Something stopped the film.",
          error: message.slice(0, 400),
        });
      }
    }
  } finally {
    clearInterval(timer);
    setRunnerActive(false);
    if (await hasQueued()) kick();
  }
}

async function processJob(id: string) {
  const job = await getRecord(id);
  if (!job) return;
  const result = await renderFilm({
    workDir: workPath(id),
    outFile: videoPath(id),
    posterFile: posterPath(id),
    storyboard: job.storyboard,
    onProgress: async (update) => {
      const current = await getRecord(id);
      if (!current) throw new Error("CANCELLED");
      await patchJob(id, update);
    },
  });
  const still = await getRecord(id);
  if (!still) {
    await rm(videoPath(id), { force: true });
    await rm(posterPath(id), { force: true });
    return;
  }
  await patchJob(id, {
    status: "done",
    stage: "done",
    phase: "Ready to watch.",
    progress: 100,
    error: undefined,
    voiceLabel: result.voiceLabel,
  });
}
