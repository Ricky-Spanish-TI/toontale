import { spawn } from "child_process";
import { mkdir, rm, writeFile } from "fs/promises";
import path from "path";
import { buildPicturePrompt, drawPicture, pictureSize } from "@/lib/images";
import type { Stage, Storyboard } from "@/lib/types";
import { FALLBACK_VOICE, speak, voiceChoice, VoiceError, type Cue } from "@/lib/tts";

const FPS = 25;

type Progress = {
  stage: Stage;
  phase: string;
  progress: number;
};

export async function renderFilm(input: {
  workDir: string;
  outFile: string;
  posterFile: string;
  storyboard: Storyboard;
  onProgress: (update: Progress) => Promise<void>;
}) {
  const { storyboard } = input;
  const size = frameSize(storyboard.aspect);
  const font = fontFile();
  const scenes = storyboard.scenes;
  const units = scenes.length * 3 + 1;
  const pct = (done: number) => Math.min(96, Math.round((done / units) * 100));
  let voice = voiceChoice(storyboard.language);
  let voiceLabel = voice.label;
  const parts: string[] = [];
  let posterSource = "";

  await mkdir(input.workDir, { recursive: true });
  let ok = false;
  try {
    const titleFile = path.join(input.workDir, "title.mp4");
    await renderCard({
      file: titleFile,
      ass: path.join(input.workDir, "title.ass"),
      font,
      width: size.w,
      height: size.h,
      seconds: 2.4,
      title: storyboard.title,
      subtitle: "A short cartoon",
    });
    parts.push(titleFile);

    for (let index = 0; index < scenes.length; index += 1) {
      const scene = scenes[index];
      const image = path.join(input.workDir, `scene-${index}.jpg`);
      const audio = path.join(input.workDir, `scene-${index}.mp3`);
      const clip = path.join(input.workDir, `scene-${index}.mp4`);
      const base = index * 3;

      await input.onProgress({
        stage: "pictures",
        phase: `Drawing picture ${index + 1} of ${scenes.length}.`,
        progress: pct(base),
      });
      await drawPicture({
        prompt: buildPicturePrompt(storyboard.style, storyboard.look, scene.visual),
        file: image,
        width: pictureSize(storyboard.aspect).width,
        height: pictureSize(storyboard.aspect).height,
        onWait: async (seconds) => {
          await input.onProgress({
            stage: "pictures",
            phase:
              seconds > 0
                ? `The free picture drawer needs a short rest. Next picture in ${seconds} seconds.`
                : `Drawing picture ${index + 1} of ${scenes.length}.`,
            progress: pct(base),
          });
        },
      });
      if (!posterSource) posterSource = image;

      await input.onProgress({
        stage: "voice",
        phase: `Recording the voice for picture ${index + 1} of ${scenes.length}.`,
        progress: pct(base + 1),
      });
      let spoken: { seconds: number; cues: Cue[] };
      try {
        spoken = await speak(scene.narration, voice.id, audio);
      } catch (error) {
        if (error instanceof VoiceError && error.retryable && voice.id !== FALLBACK_VOICE.id) {
          voice = FALLBACK_VOICE;
          voiceLabel = FALLBACK_VOICE.label;
          spoken = await speak(scene.narration, voice.id, audio);
        } else if (error instanceof VoiceError) {
          throw new Error(error.message);
        } else {
          throw error;
        }
      }
      voiceLabel = voice.label;

      await input.onProgress({
        stage: "movement",
        phase: `Adding movement to picture ${index + 1} of ${scenes.length}.`,
        progress: pct(base + 2),
      });
      await renderScene({
        image,
        audio,
        file: clip,
        ass: path.join(input.workDir, `scene-${index}.ass`),
        font,
        width: size.w,
        height: size.h,
        preWidth: size.preW,
        preHeight: size.preH,
        audioSeconds: spoken.seconds,
        cues: spoken.cues,
        narration: scene.narration,
        motion: index,
      });
      parts.push(clip);
    }

    const endFile = path.join(input.workDir, "end.mp4");
    await renderCard({
      file: endFile,
      ass: path.join(input.workDir, "end.ass"),
      font,
      width: size.w,
      height: size.h,
      seconds: 1.8,
      title: "The end",
      subtitle: "",
      hold: true,
    });
    parts.push(endFile);

    await input.onProgress({
      stage: "stitch",
      phase: "Putting the film together.",
      progress: pct(scenes.length * 3),
    });
    if (posterSource) await makePoster(posterSource, input.posterFile);
    await concat(parts, path.join(input.workDir, "list.txt"), input.outFile);
    ok = true;
    return { voiceLabel };
  } finally {
    await rm(input.workDir, { recursive: true, force: true });
    if (!ok) {
      await rm(input.outFile, { force: true });
      await rm(input.posterFile, { force: true });
    }
  }
}

function frameSize(aspect: Storyboard["aspect"]) {
  if (aspect === "16:9") {
    return { w: 854, h: 480, preW: 1280, preH: 720 };
  }
  return { w: 480, h: 854, preW: 720, preH: 1280 };
}

function fontFile() {
  const bundled = path.join(process.cwd(), "assets/fonts/LiberationSans-Bold.ttf");
  return bundled;
}

async function renderScene(input: {
  image: string;
  audio: string;
  file: string;
  ass: string;
  font: string;
  width: number;
  height: number;
  preWidth: number;
  preHeight: number;
  audioSeconds: number;
  cues: Cue[];
  narration: string;
  motion: number;
}) {
  const lead = 0.25;
  const duration = Math.max(4.5, Math.round((input.audioSeconds + 0.9) * 10) / 10);
  const frames = Math.max(1, Math.round(duration * FPS));
  const actual = frames / FPS;
  const fadeOut = Math.max(0.3, actual - 0.3).toFixed(3);
  await writeFile(
    input.ass,
    sceneAss(input.width, input.height, input.cues, input.narration, lead, actual),
  );
  const filters = [
    `scale=${input.preWidth}:${input.preHeight}:force_original_aspect_ratio=increase`,
    `crop=${input.preWidth}:${input.preHeight}`,
    `zoompan=${motion(input.motion, frames)}:d=${frames}:s=${input.width}x${input.height}:fps=${FPS}`,
    "fade=t=in:st=0:d=0.25",
    `fade=t=out:st=${fadeOut}:d=0.25`,
    `subtitles=${escapeFilter(input.ass)}:fontsdir=${escapeFilter(path.dirname(input.font))}`,
    "setsar=1",
    "format=yuv420p",
  ].join(",");
  const audioOut = Math.max(0.2, actual - 0.25).toFixed(3);
  await ffmpeg([
    "-y",
    "-i",
    input.image,
    "-i",
    input.audio,
    "-filter_complex",
    `[0:v]${filters}[v];[1:a]aformat=sample_rates=44100:channel_layouts=stereo,adelay=250|250,apad,afade=t=in:st=0:d=0.08,afade=t=out:st=${audioOut}:d=0.25[a]`,
    "-map",
    "[v]",
    "-map",
    "[a]",
    "-frames:v",
    String(frames),
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "26",
    "-tune",
    "stillimage",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "96k",
    "-ar",
    "44100",
    "-ac",
    "2",
    "-movflags",
    "+faststart",
    input.file,
  ]);
}

async function renderCard(input: {
  file: string;
  ass: string;
  font: string;
  width: number;
  height: number;
  seconds: number;
  title: string;
  subtitle: string;
  hold?: boolean;
}) {
  const frames = Math.round(input.seconds * FPS);
  const actual = frames / FPS;
  const fadeOut = Math.max(0.2, actual - 0.3).toFixed(3);
  const fades = input.hold
    ? "fade=t=in:st=0:d=0.15"
    : `fade=t=in:st=0:d=0.2,fade=t=out:st=${fadeOut}:d=0.25`;
  await writeFile(input.ass, cardAss(input.width, input.height, input.title, input.subtitle, actual));
  await ffmpeg([
    "-y",
    "-f",
    "lavfi",
    "-i",
    `color=c=0x245E54:s=${input.width}x${input.height}:r=${FPS}`,
    "-f",
    "lavfi",
    "-i",
    "anullsrc=r=44100:cl=stereo",
    "-t",
    actual.toFixed(3),
    "-vf",
    `${fades},subtitles=${escapeFilter(input.ass)}:fontsdir=${escapeFilter(path.dirname(input.font))},setsar=1,format=yuv420p`,
    "-frames:v",
    String(frames),
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "26",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "96k",
    "-ar",
    "44100",
    "-ac",
    "2",
    input.file,
  ]);
}

async function makePoster(image: string, poster: string) {
  await mkdir(path.dirname(poster), { recursive: true });
  await ffmpeg([
    "-y",
    "-i",
    image,
    "-vf",
    "scale=480:-2",
    "-frames:v",
    "1",
    "-q:v",
    "3",
    poster,
  ]);
}

async function concat(files: string[], listFile: string, outFile: string) {
  await mkdir(path.dirname(outFile), { recursive: true });
  const body = files.map((file) => `file '${file.replace(/'/g, "'\\''")}'`).join("\n");
  await writeFile(listFile, body);
  await ffmpeg([
    "-y",
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    listFile,
    "-c",
    "copy",
    "-movflags",
    "+faststart",
    outFile,
  ]);
}

function motion(kind: number, frames: number) {
  const span = Math.max(1, frames);
  const center = "x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'";
  if (kind % 4 === 0) return `z='min(1.0+0.12*on/${span}\\,1.12)':${center}`;
  if (kind % 4 === 1) return `z='1.12':x='(iw-iw/zoom)*on/${span}':y='(ih-ih/zoom)/2'`;
  if (kind % 4 === 2) return `z='max(1.12-0.12*on/${span}\\,1.0)':${center}`;
  return `z='1.12':x='(iw-iw/zoom)*(1-on/${span})':y='(ih-ih/zoom)/2'`;
}

function sceneAss(
  width: number,
  height: number,
  cues: Cue[],
  narration: string,
  lead: number,
  total: number,
) {
  const size = width < height ? 64 : 48;
  // Sit above the phone's video controls, which cover the bottom of the picture.
  const margin = width < height ? 220 : 140;
  const lines = cues
    .map((cue) => {
      const start = cue.start === 0 && cue.end === 0 ? lead : lead + cue.start;
      const end = cue.start === 0 && cue.end === 0 ? total - 0.2 : lead + cue.end;
      if (end <= start || start >= total) return "";
      return `Dialogue: 0,${assTime(start)},${assTime(Math.min(end, total - 0.05))},Cap,,0,0,0,,${assText(cue.text)}`;
    })
    .filter(Boolean);
  const events = lines.length
    ? lines
    : [
        `Dialogue: 0,${assTime(lead)},${assTime(total - 0.2)},Cap,,0,0,0,,${assText(narration)}`,
      ];
  return assDocument(width, height, size, 2, margin, events);
}

function cardAss(width: number, height: number, title: string, subtitle: string, total: number) {
  const events = [
    `Dialogue: 0,${assTime(0.15)},${assTime(total - 0.15)},Title,,0,0,0,,${assText(title)}`,
  ];
  if (subtitle) {
    events.push(
      `Dialogue: 0,${assTime(0.3)},${assTime(total - 0.15)},Sub,,0,0,0,,${assText(subtitle)}`,
    );
  }
  return `[Script Info]
ScriptType: v4.00+
WrapStyle: 0
PlayResX: ${width}
PlayResY: ${height}
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Title,Liberation Sans,${width < height ? 78 : 68},&H00FFF8EE,&H000000FF,&H00241910,&H00241910,-1,0,0,0,100,100,0,0,1,5,0,5,70,70,40,1
Style: Sub,Liberation Sans,${width < height ? 42 : 36},&H00F3D27A,&H000000FF,&H00241910,&H00241910,-1,0,0,0,100,100,0,0,1,3,0,5,80,80,40,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${events.join("\n")}
`;
}

function assDocument(
  width: number,
  height: number,
  size: number,
  align: number,
  marginV: number,
  events: string[],
) {
  return `[Script Info]
ScriptType: v4.00+
WrapStyle: 0
PlayResX: ${width}
PlayResY: ${height}
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,Liberation Sans,${size},&H00FFF8EE,&H000000FF,&H00191014,&HCC191014,-1,0,0,0,100,100,0,0,3,16,0,${align},48,48,${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${events.join("\n")}
`;
}

function assTime(seconds: number) {
  const clamped = Math.max(0, seconds);
  const whole = Math.floor(clamped);
  const cs = Math.min(99, Math.round((clamped - whole) * 100));
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

function assText(text: string) {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\{/g, "\\{")
    .replace(/\}/g, "\\}")
    .replace(/\r?\n/g, "\\N");
}

function escapeFilter(filePath: string) {
  return filePath
    .replace(/\\/g, "/")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'")
    .replace(/\[/g, "\\[")
    .replace(/\]/g, "\\]")
    .replace(/,/g, "\\,");
}

function ffmpeg(args: string[]) {
  const full = ["-threads", "1", "-filter_threads", "1", ...args];
  return new Promise<void>((resolve, reject) => {
    const proc = spawn("ffmpeg", full, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    proc.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
      if (stderr.length > 24_000) stderr = stderr.slice(-24_000);
    });
    proc.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") {
        reject(new Error("ffmpeg is not installed on this computer, so the film can't be made."));
        return;
      }
      reject(error);
    });
    proc.on("close", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      console.error("ffmpeg failed", stderr.slice(-1200));
      reject(new Error("The film couldn't be put together. Tap Try again."));
    });
  });
}
