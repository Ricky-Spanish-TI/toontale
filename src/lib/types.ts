export type StyleId = "storybook" | "comic" | "clay";
export type AspectId = "9:16" | "16:9";
export type ResearchVia = "google" | "wikipedia" | "none";

export type Scene = {
  narration: string;
  visual: string;
};

export type Source = {
  title: string;
  url: string;
};

export type Storyboard = {
  title: string;
  researchSummary: string;
  sources: Source[];
  searchQueries: string[];
  language: string;
  look: string;
  style: StyleId;
  aspect: AspectId;
  scenes: Scene[];
  researchVia: ResearchVia;
};

export type Stage =
  | "queued"
  | "pictures"
  | "voice"
  | "movement"
  | "stitch"
  | "done";

export type JobStatus = "queued" | "running" | "done" | "error";

export type PublicJob = {
  id: string;
  createdAt: string;
  updatedAt: string;
  idea: string;
  storyboard: Storyboard;
  status: JobStatus;
  stage: Stage;
  phase: string;
  progress: number;
  error?: string;
  voiceLabel?: string;
  hasVideo: boolean;
  hasPoster: boolean;
};

export const MAX_SCENES = 5;
export const MAX_IDEA = 1500;
export const MAX_NARRATION = 280;
export const MAX_VISUAL = 400;
export const MAX_TITLE = 80;
