export function geminiKey() {
  const key = process.env.GEMINI_API_KEY?.trim();
  return key || undefined;
}

export function geminiModel() {
  return process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
}

export function appPassword() {
  const password = process.env.APP_PASSWORD?.trim();
  return password || undefined;
}

export function ttsVoice() {
  return process.env.TTS_VOICE?.trim() || "";
}
