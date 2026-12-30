const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");

const URL_RE = /^https?:\/\/\S+$/i;

function isUrl(text) {
  return URL_RE.test(String(text || "").trim());
}

function run(bin, args, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        const detail = String(stderr || err.message || "").trim().split("\n").slice(-1)[0];
        const error = new Error(`${bin} failed: ${detail}`);
        error.code = err.code;
        return reject(error);
      }
      resolve({ stdout: String(stdout || ""), stderr: String(stderr || "") });
    });
  });
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error("cannot read the tool output");
  }
}

function sourceName(url) {
  const lower = String(url || "").toLowerCase();
  if (lower.includes("soundcloud.com")) return "SoundCloud";
  if (lower.includes("youtube.com") || lower.includes("youtu.be")) return "YouTube";
  if (lower.includes("spotify.com")) return "Spotify";
  if (lower.includes("bandcamp.com")) return "Bandcamp";
  if (lower.includes("vimeo.com")) return "Vimeo";
  return "link";
}

function describeEntry(entry) {
  return {
    title: entry.title || entry.fulltitle || entry.url || "بدون نام",
    url: entry.webpage_url || entry.url || "",
    duration: Number(entry.duration) || 0,
    source: sourceName(entry.webpage_url || entry.url || ""),
    uploader: entry.uploader || entry.channel || "",
  };
}

/**
 * Uses yt-dlp to search or download audio from SoundCloud, YouTube and other
 * sites. yt-dlp is optional: every method fails with a clear message when the
 * binary is missing.
 */
class MediaTools {
  constructor({ bin = "yt-dlp", ffmpeg = "ffmpeg" } = {}) {
    this.bin = bin;
    this.ffmpeg = ffmpeg;
  }

  async version(bin = this.bin) {
    try {
      const { stdout } = await run(bin, ["--version"], 10000);
      return stdout.trim();
    } catch (err) {
      return "";
    }
  }

  async available() {
    const [ytdlp, ffmpeg] = await Promise.all([this.version(this.bin), this.version(this.ffmpeg)]);
    return { ytdlp: Boolean(ytdlp), ffmpeg: Boolean(ffmpeg), ytdlpVersion: ytdlp, ffmpegVersion: ffmpeg };
  }

  async search(query, { limit = 5, source = "soundcloud" } = {}) {
    const prefix = source === "youtube" ? "ytsearch" : "scsearch";
    const { stdout } = await run(this.bin, [
      `${prefix}${limit}:${query}`,
      "--flat-playlist",
      "--dump-single-json",
      "--no-warnings",
      "--skip-download",
    ]);
    const data = parseJson(stdout);
    const entries = Array.isArray(data.entries) ? data.entries : [data];
    return entries.filter(Boolean).map(describeEntry).filter((item) => item.url).slice(0, limit);
  }

  async info(url) {
    const { stdout } = await run(this.bin, [url, "--flat-playlist", "--dump-single-json", "--no-warnings", "--skip-download"]);
    const data = parseJson(stdout);
    const entries = Array.isArray(data.entries) ? data.entries : [data];
    return entries.filter(Boolean).map(describeEntry);
  }

  /**
   * Downloads one track or a playlist as mp3 files into dir.
   * Returns an array of { title, path, filename }.
   */
  async download(url, dir, { maxTracks = 10 } = {}) {
    fs.mkdirSync(dir, { recursive: true });
    const template = path.join(dir, "%(title)s [%(id)s].%(ext)s");
    const { stdout } = await run(
      this.bin,
      [
        url,
        "--extract-audio",
        "--audio-format",
        "mp3",
        "--audio-quality",
        "0",
        "--no-warnings",
        "--no-progress",
        "--playlist-end",
        String(maxTracks),
        "--no-simulate",
        "--print",
        "after_move:filepath",
        "-o",
        template,
      ],
      600000
    );
    const files = String(stdout || "")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((file) => {
        const full = path.resolve(file);
        const filename = path.basename(full);
        return {
          path: full,
          filename,
          title: filename.replace(/\s*\[[^\]]*\]\.[^.]+$/, "").replace(/\.[^.]+$/, ""),
        };
      })
      .filter((file) => fs.existsSync(file.path));
    if (files.length === 0) throw new Error("no audio file was downloaded");
    return files;
  }
}

module.exports = { MediaTools, isUrl, sourceName, describeEntry, run };
