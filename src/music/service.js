const fs = require("fs");
const path = require("path");
const { TeamSpeak } = require("ts3-nodejs-library");
const { listTracks, searchTracks } = require("./library");
const { MediaTools, isUrl } = require("./sources");

/**
 * One place for both bots: local library, online search and link download.
 */
class MusicService {
  constructor({ config }) {
    this.config = config;
    this.tools = new MediaTools({ bin: config.download.bin, ffmpeg: config.download.ffmpeg });
    this.dir = config.music.dir;
    this.downloadDir = config.download.dir;
    this.extensions = config.music.extensions;
  }

  get downloadEnabled() {
    return Boolean(this.config.download.enabled);
  }

  get maxTracks() {
    return Math.max(1, Number(this.config.download.maxTracks) || 10);
  }

  list() {
    return listTracks(this.dir, this.extensions);
  }

  searchLocal(query) {
    return searchTracks(this.list(), query);
  }

  async toolsStatus() {
    return this.tools.available();
  }

  async searchOnline(query, { limit = 5 } = {}) {
    if (!this.downloadEnabled) throw new Error("DOWNLOAD_ENABLED=false");
    return this.tools.search(query, { limit, source: "soundcloud" });
  }

  /**
   * Downloads one track or a whole playlist and returns the saved files.
   */
  async fetchLink(url, { maxTracks } = {}) {
    if (!this.downloadEnabled) throw new Error("DOWNLOAD_ENABLED=false");
    if (!isUrl(url)) throw new Error("this is not a link");
    fs.mkdirSync(this.downloadDir, { recursive: true });
    return this.tools.download(url, this.downloadDir, {
      maxTracks: maxTracks || this.maxTracks,
    });
  }

  /**
   * Finds a song by name and downloads the first result.
   */
  async fetchByQuery(query) {
    const results = await this.searchOnline(query, { limit: 1 });
    if (results.length === 0) throw new Error(`نتیجه‌ای برای «${query}» پیدا نشد`);
    const files = await this.fetchLink(results[0].url, { maxTracks: 1 });
    return { files, source: results[0].source, url: results[0].url };
  }
}

/**
 * Small TeamSpeak query connection used by the self test only.
 */
async function checkTs3(config) {
  const cfg = config.ts3;
  if (!cfg.enabled) return { status: "skip", detail: "TS3_ENABLED=false یا TS3_HOST خالی است" };
  const params = {
    host: cfg.host,
    queryport: cfg.queryPort,
    username: cfg.username,
    password: cfg.password,
    nickname: `${cfg.nickname}-check`,
  };
  if (cfg.serverPort) params.serverport = cfg.serverPort;
  let ts3;
  try {
    ts3 = await TeamSpeak.connect(params);
    const info = await ts3.getServerInfo().catch(() => null);
    return {
      status: "ok",
      detail: info && info.name ? `وصل شد به «${info.name}»` : "اتصال برقرار شد",
    };
  } catch (err) {
    return { status: "fail", detail: err.message };
  } finally {
    if (ts3) {
      try {
        await ts3.quit();
      } catch (err) {
        /* ignore */
      }
    }
  }
}

function checkTelegram(config) {
  const token = config.telegram.token;
  if (!token) {
    return Promise.resolve({ status: "skip", detail: "توکن خالی است — اختیاری، ربات بدون تلگرام هم کار می‌کند" });
  }
  if (!/^\d{6,}:[\w-]{20,}$/.test(token)) {
    return Promise.resolve({ status: "fail", detail: "شکل توکن درست نیست" });
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  return fetch(`https://api.telegram.org/bot${token}/getMe`, { signal: controller.signal })
    .then((response) => response.json())
    .then((data) => {
      if (data && data.ok) return { status: "ok", detail: `ربات: @${data.result.username}` };
      return { status: "fail", detail: (data && data.description) || "پاسخ تلگرام درست نبود" };
    })
    .catch((err) => ({
      status: "fail",
      detail: err.name === "AbortError" ? "تلگرام در ۲۰ ثانیه پاسخ نداد" : err.message,
    }))
    .finally(() => clearTimeout(timer));
}

function dirState(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, ".write-test");
    fs.writeFileSync(file, "ok");
    fs.unlinkSync(file);
    return { ok: true, detail: dir };
  } catch (err) {
    return { ok: false, detail: err.message };
  }
}

/**
 * Runs every check the panel shows. Each row is
 * { name, status: ok | warn | fail | skip, detail }.
 */
async function runChecks({ config, music }) {
  const rows = [];

  const nodeMajor = Number(process.versions.node.split(".")[0]);
  rows.push({
    name: "نسخه‌ی Node.js",
    status: nodeMajor >= 18 ? "ok" : "fail",
    detail: `v${process.versions.node}${nodeMajor >= 18 ? "" : " — نسخه‌ی ۱۸ یا بالاتر لازم است"}`,
  });

  const musicDir = dirState(config.music.dir);
  rows.push({
    name: "فولدر آهنگ‌ها",
    status: musicDir.ok ? "ok" : "fail",
    detail: musicDir.ok ? `${musicDir.detail} — ${music.list().length} آهنگ` : musicDir.detail,
  });

  const dataDir = dirState(path.dirname(config.presence.dataFile));
  rows.push({
    name: "فولدر داده‌ها",
    status: dataDir.ok ? "ok" : "fail",
    detail: dataDir.ok ? dataDir.detail : dataDir.detail,
  });

  rows.push({ name: "تلگرام", ...(await checkTelegram(config)) });

  const admins = config.telegram.adminChatIds;
  rows.push({
    name: "شناسه‌ی چت ادمین",
    status: admins.length === 0 ? "warn" : admins.every((id) => /^-?\d+$/.test(id)) ? "ok" : "fail",
    detail:
      admins.length === 0
        ? "خالی است — گزارش حضور فقط در کنسول چاپ می‌شود"
        : admins.join(", "),
  });

  rows.push({ name: "TeamSpeak", ...(await checkTs3(config)) });

  if (config.download.enabled) {
    const tools = await music.toolsStatus();
    rows.push({
      name: "دانلود آنلاین (yt-dlp)",
      status: tools.ytdlp ? "ok" : "warn",
      detail: tools.ytdlp
        ? `نصب است (${tools.ytdlpVersion})`
        : "نصب نیست — جست‌وجو و لینک کار نمی‌کند. نصب: sudo apt install yt-dlp",
    });
    rows.push({
      name: "تبدیل صدا (ffmpeg)",
      status: tools.ffmpeg ? "ok" : "warn",
      detail: tools.ffmpeg ? "نصب است" : "نصب نیست — تبدیل به mp3 کار نمی‌کند. نصب: sudo apt install ffmpeg",
    });
  } else {
    rows.push({
      name: "دانلود آنلاین",
      status: "skip",
      detail: "DOWNLOAD_ENABLED=false — فقط آهنگ‌های لوکال",
    });
  }

  const failed = rows.filter((row) => row.status === "fail").length;
  return {
    ok: failed === 0,
    failed,
    rows,
    checkedAt: new Date().toISOString(),
  };
}

module.exports = { MusicService, runChecks, checkTs3, checkTelegram };
