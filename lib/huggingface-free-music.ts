export type ConnectedFreeMusicMode = "text-to-music" | "lyrics-to-song";
export type ConnectedFreeMusicStyle =
  | "country"
  | "folk"
  | "rock"
  | "blues"
  | "classical"
  | "disco"
  | "funk"
  | "pop"
  | "jazz"
  | "electronic"
  | "hip-hop"
  | "r-and-b";
export type ConnectedFreeMusicVocal = "random" | "male" | "female";

export const HF_FREE_MUSIC_SPACE = "ACE-Step/ACE-Step";
export const HF_FREE_MUSIC_ENDPOINT = "/__call__";
export const HF_FREE_MUSIC_TIMEOUT_MS = 4 * 60 * 1000;

const MUSIC_STYLES = new Set<ConnectedFreeMusicStyle>([
  "country",
  "folk",
  "rock",
  "blues",
  "classical",
  "disco",
  "funk",
  "pop",
  "jazz",
  "electronic",
  "hip-hop",
  "r-and-b",
]);
const VOCALS = new Set<ConnectedFreeMusicVocal>(["random", "male", "female"]);

export function isConnectedFreeMusicMode(
  value: string,
): value is ConnectedFreeMusicMode {
  return value === "text-to-music" || value === "lyrics-to-song";
}

export function isConnectedFreeMusicStyle(
  value: string,
): value is ConnectedFreeMusicStyle {
  return MUSIC_STYLES.has(value as ConnectedFreeMusicStyle);
}

export function isConnectedFreeMusicVocal(
  value: string,
): value is ConnectedFreeMusicVocal {
  return VOCALS.has(value as ConnectedFreeMusicVocal);
}

function normalizeLyrics(lyrics: string) {
  const trimmed = lyrics.trim();
  return /^\s*\[[^\]]+\]/m.test(trimmed) ? trimmed : `[verse]\n${trimmed}`;
}

export function buildConnectedFreeMusicPayload({
  mode,
  prompt,
  lyrics,
  duration,
  musicStyle,
  vocalPreference,
}: {
  mode: ConnectedFreeMusicMode;
  prompt: string;
  lyrics: string;
  duration: number;
  musicStyle: ConnectedFreeMusicStyle;
  vocalPreference: ConnectedFreeMusicVocal;
}): Record<string, unknown> {
  const stylePrompt = musicStyle === "r-and-b" ? "R&B" : musicStyle;
  const modelPrompt =
    mode === "text-to-music"
      ? `${prompt.trim()}, ${stylePrompt}, instrumental music`
      : [
          stylePrompt,
          vocalPreference === "random"
            ? "expressive lead vocal"
            : `${vocalPreference} lead vocal`,
          "full song",
        ].join(", ");

  return {
    audio_duration: duration,
    prompt: modelPrompt,
    lyrics: mode === "text-to-music" ? "[instrumental]" : normalizeLyrics(lyrics),
    infer_step: 60,
    guidance_scale: 15,
    scheduler_type: "euler",
    cfg_type: "apg",
    omega_scale: 10,
    manual_seeds: null,
    guidance_interval: 0.5,
    guidance_interval_decay: 0,
    min_guidance_scale: 3,
    use_erg_tag: true,
    use_erg_lyric: mode === "lyrics-to-song",
    use_erg_diffusion: true,
    oss_steps: null,
    guidance_scale_text: 0,
    guidance_scale_lyric: 0,
    audio2audio_enable: false,
    ref_audio_strength: 0.5,
    ref_audio_input: null,
    lora_name_or_path: "none",
  };
}

function normalizeAudioUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const baseUrl = "https://ace-step-ace-step.hf.space";
  if (trimmed.startsWith("/gradio_api/file=")) return `${baseUrl}${trimmed}`;
  if (/\.(mp3|wav|m4a|ogg|flac)(\?.*)?$/i.test(trimmed)) {
    return `${baseUrl}/gradio_api/file=${encodeURI(trimmed)}`;
  }
  return null;
}

export function extractConnectedFreeMusicUrl(
  value: unknown,
  depth = 0,
): string | null {
  if (depth > 6 || value == null) return null;
  if (typeof value === "string") return normalizeAudioUrl(value);
  if (Array.isArray(value)) {
    for (const item of value) {
      const result = extractConnectedFreeMusicUrl(item, depth + 1);
      if (result) return result;
    }
    return null;
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    for (const key of ["url", "data", "path", "audio", "name"]) {
      const result = extractConnectedFreeMusicUrl(record[key], depth + 1);
      if (result) return result;
    }
  }
  return null;
}

export function getConnectedFreeMusicErrorCode(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (/401|403|unauthorized|invalid.*token|authentication/i.test(message)) {
    return "hf_connection_expired";
  }
  if (/ZeroGPU quota|GPU quota|quota exceeded|exceeded your .*quota/i.test(message)) {
    return "hf_quota_exhausted";
  }
  if (/no gpu was available|higher priority|queue.*full|busy|overloaded/i.test(message)) {
    return "gpu_unavailable";
  }
  if (/timeout|timed out|sleeping|cold start/i.test(message)) return "timeout";
  if (/Failed to fetch|NetworkError|Load failed|ECONN|socket/i.test(message)) {
    return "network";
  }
  return "model_unavailable";
}
