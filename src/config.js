const path = require("path");
require("dotenv").config();

function env(name, fallback = "") {
  const value = process.env[name];
  if (value === undefined || String(value).trim() === "") return fallback;
  return String(value).trim();
}

function envNumber(name, fallback) {
  const value = Number(env(name));
  return Number.isFinite(value) ? value : fallback;
}

function envBool(name, fallback) {
  const value = env(name).toLowerCase();
  if (value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(value);
}

function envList(name, fallback = []) {
  const raw = env(name);
  if (!raw) return fallback;
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

const ts3Host = env("TS3_HOST");

const config = {
  ts3: {
    enabled: envBool("TS3_ENABLED", true) && Boolean(ts3Host),
    host: ts3Host || "127.0.0.1",
    queryPort: envNumber("TS3_QUERY_PORT", 10011),
    serverPort: env("TS3_SERVER_PORT") ? envNumber("TS3_SERVER_PORT", 9987) : undefined,
    username: env("TS3_QUERY_USER", "serveradmin"),
    password: env("TS3_QUERY_PASSWORD"),
    nickname: env("TS3_NICKNAME", "MTEA Bot"),
    presenceGroupId: env("TS3_PRESENCE_GROUP_ID"),
    presenceGroupName: env("TS3_PRESENCE_GROUP_NAME"),
    helperGroupIds: envList("TS3_HELPER_GROUP_IDS"),
    helperGroupNames: envList("TS3_HELPER_GROUP_NAMES"),
    supportChannelPatterns: envList("TS3_SUPPORT_CHANNELS", [
      "need help",
      "needhelp",
      "support",
      "help",
      "پشتیبانی",
      "نیاز به کمک",
    ]),
    pokeMessage: env(
      "TS3_POKE_MESSAGE",
      "{user} در چنل «{channel}» به کمک نیاز دارد. لطفاً بررسی کنید."
    ),
    pokeCooldownSeconds: envNumber("TS3_POKE_COOLDOWN_SECONDS", 300),
  },
  presence: {
    trackedUids: envList("TRACKED_UIDS"),
    trackedNames: envList("TRACKED_NAMES"),
    reportHour: envNumber("PRESENCE_REPORT_HOUR", 23),
    reportMinute: envNumber("PRESENCE_REPORT_MINUTE", 0),
    dataFile: path.resolve(env("PRESENCE_DATA_FILE", "data/presence.json")),
  },
  telegram: {
    token: env("TELEGRAM_BOT_TOKEN"),
    adminChatIds: envList("TELEGRAM_ADMIN_CHAT_IDS").map(String),
  },
  music: {
    dir: path.resolve(env("MUSIC_DIR", "music")),
    extensions: envList("MUSIC_EXTENSIONS", [
      ".mp3",
      ".m4a",
      ".ogg",
      ".opus",
      ".flac",
      ".wav",
      ".aac",
    ]).map((ext) => (ext.startsWith(".") ? ext : `.${ext}`)),
  },
  download: {
    enabled: envBool("DOWNLOAD_ENABLED", true),
    bin: env("YTDLP_PATH", "yt-dlp"),
    ffmpeg: env("FFMPEG_PATH", "ffmpeg"),
    maxTracks: envNumber("MAX_PLAYLIST_TRACKS", 10),
    dir: path.resolve(env("DOWNLOAD_DIR", "music/downloads")),
  },
  panel: {
    enabled: envBool("PANEL_ENABLED", true),
    host: env("PANEL_HOST", "127.0.0.1"),
    port: envNumber("PANEL_PORT", 8080),
    key: env("PANEL_KEY"),
  },
};

config.telegram.enabled = Boolean(config.telegram.token);

module.exports = config;
