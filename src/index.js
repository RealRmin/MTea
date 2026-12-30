const path = require("path");
const config = require("./config");
const { PresenceTracker, dateKey } = require("./presence/tracker");
const { MusicService } = require("./music/service");
const { createTelegramBot } = require("./telegram/bot");
const { startTs3Bot } = require("./ts3/bot");
const { startPanel } = require("./web/panel");
const { isUrl } = require("./music/sources");

function startReportScheduler({ tracker, sendReport, hour, minute }) {
  let lastSent = "";
  const timer = setInterval(async () => {
    const now = new Date();
    if (now.getHours() !== hour || now.getMinutes() !== minute) return;
    const today = dateKey(now);
    if (lastSent === today) return;
    lastSent = today;
    console.log("[report] sending daily attendance report");
    await sendReport(tracker.report(today));
  }, 30000);
  timer.unref();
  return timer;
}

function withTimeout(promise, ms, label) {
  let timer;
  const stop = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms / 1000}s`)), ms);
  });
  return Promise.race([promise, stop]).finally(() => clearTimeout(timer));
}

const TS3_HELP = [
  "دستورها:",
  "!play <اسم آهنگ یا لینک>",
  "!search <متن>",
  "!songs",
  "!report",
  "!help",
].join("\n");

/**
 * Text commands that come from TeamSpeak chat. The answer goes back to the
 * sender as a private message. Downloaded audio is also sent to Telegram when
 * Telegram is on.
 */
function createChatCommands({ config: cfg, tracker, music, sendAudioToAdmins }) {
  async function handleText(raw) {
    const text = String(raw || "").trim().replace(/^!+/, "");
    const [word, ...rest] = text.split(/\s+/);
    const command = (word || "").toLowerCase();
    const arg = rest.join(" ").trim();

    if (!command || ["help", "?", "راهنما"].includes(command)) return TS3_HELP;

    if (command === "songs" || command === "list") {
      const tracks = music.list();
      if (tracks.length === 0) return "هیچ آهنگی در فولدر نیست.";
      const lines = tracks.slice(0, 20).map((track) => `${track.number}. ${track.title}`);
      return [`آهنگ‌های لوکال (${tracks.length}):`, ...lines].join("\n");
    }

    if (command === "report") return tracker.report();

    if (command === "search") {
      if (!arg) return "متن جست‌وجو را بنویسید. مثال: !search esfand";
      const local = music.searchLocal(arg).slice(0, 5);
      const lines = [`جست‌وجو: ${arg}`];
      if (local.length > 0) lines.push("در کتابخانه:", ...local.map((t) => `- ${t.title}`));
      if (music.downloadEnabled) {
        try {
          const online = await music.searchOnline(arg, { limit: 5 });
          if (online.length > 0) {
            lines.push("در ساندکلود:");
            for (const item of online) lines.push(`- ${item.title}\n  ${item.url}`);
          }
        } catch (err) {
          lines.push(`جست‌وجوی آنلاین کار نکرد: ${err.message}`);
        }
      }
      return lines.join("\n");
    }

    if (command === "play" || command === "song" || command === "p") {
      if (!arg) return "اسم آهنگ یا لینک را بنویسید. مثال: !play esfand";
      if (isUrl(arg)) {
        if (!music.downloadEnabled) return "دانلود آنلاین خاموش است.";
        try {
          const files = await music.fetchLink(arg);
          const sent = sendAudioToAdmins ? await sendAudioToAdmins(files, "درخواست از TeamSpeak") : 0;
          const names = files.map((file) => file.title).join(", ");
          return sent > 0
            ? `${files.length} آهنگ دانلود شد و به تلگرام رفت: ${names}`
            : `${files.length} آهنگ دانلود شد: ${names}\nفایل‌ها در: music/downloads`;
        } catch (err) {
          return `دانلود نشد: ${err.message}`;
        }
      }
      const local = music.searchLocal(arg);
      if (local.length > 0) {
        const sent = sendAudioToAdmins ? await sendAudioToAdmins([local[0]], "درخواست از TeamSpeak") : 0;
        return sent > 0
          ? `«${local[0].title}» از کتابخانه به تلگرام رفت.`
          : `«${local[0].title}» در کتابخانه هست. تلگرام خاموش است، از پنل یا فولدر music بردارید.`;
      }
      if (!music.downloadEnabled) return "پیدا نشد. دانلود آنلاین هم خاموش است.";
      try {
        const { files, source } = await music.fetchByQuery(arg);
        const sent = sendAudioToAdmins ? await sendAudioToAdmins(files, "درخواست از TeamSpeak") : 0;
        return sent > 0
          ? `«${files[0].title}» از ${source} دانلود و به تلگرام رفت.`
          : `«${files[0].title}» از ${source} دانلود شد. فایل در music/downloads است.`;
      } catch (err) {
        return `دانلود نشد: ${err.message}`;
      }
    }

    return `دستور ناشناخته: ${command}\n${TS3_HELP}`;
  }

  return { handleText };
}

async function main() {
  const tracker = new PresenceTracker({
    dataFile: config.presence.dataFile,
    trackedUids: config.presence.trackedUids,
    trackedNames: config.presence.trackedNames,
  });
  tracker.startAutoFlush(60000);

  const music = new MusicService({ config });

  let telegram = null;
  if (config.telegram.enabled) {
    try {
      telegram = createTelegramBot({ config, tracker, music });
      console.log("[telegram] connecting to api.telegram.org ...");
      const me = await withTimeout(telegram.bot.telegram.getMe(), 20000, "Telegram connection");
      console.log(`[telegram] logged in as @${me.username}`);
      await telegram.bot.launch();
      console.log("[telegram] bot started, send /start to the bot");
      startReportScheduler({
        tracker,
        sendReport: telegram.sendReport,
        hour: config.presence.reportHour,
        minute: config.presence.reportMinute,
      });
    } catch (err) {
      console.error(`[telegram] not available: ${err.message}`);
      console.error("[telegram] the bot keeps running without Telegram. Check the token and the network.");
      telegram = null;
    }
  } else {
    console.log("[telegram] off: TELEGRAM_BOT_TOKEN is empty (optional)");
  }

  const state = {
    ts3Connected: false,
    lastCheck: null,
    startedAt: new Date().toISOString(),
  };

  const chatCommands = createChatCommands({
    config,
    tracker,
    music,
    sendAudioToAdmins: telegram ? telegram.sendAudioToAdmins : null,
  });

  let ts3 = null;
  if (config.ts3.enabled) {
    try {
      ts3 = await startTs3Bot({ config, tracker, commands: chatCommands });
      state.ts3Connected = true;
    } catch (err) {
      console.error(`[ts3] start failed: ${err.message}`);
      console.error("[ts3] check TS3_HOST, the query login and the port. Telegram keeps running.");
    }
  } else {
    console.log("[ts3] off: TS3_ENABLED=false or TS3_HOST is empty");
  }

  if (!telegram && !ts3 && !config.panel.enabled) {
    console.error("Nothing is on. Set TELEGRAM_BOT_TOKEN, or TS3_HOST, or PANEL_ENABLED=true.");
    process.exit(1);
  }

  const tools = await music.toolsStatus().catch(() => ({}));

  if (config.panel.enabled) {
    startPanel({
      config,
      music,
      state: {
        current: () => ({
          version: require("../package.json").version,
          uptimeSeconds: Math.round(process.uptime()),
          startedAt: state.startedAt,
          ts3: state.ts3Connected,
          telegram: Boolean(telegram),
          tracks: music.list().length,
          ytdlp: Boolean(tools.ytdlp),
          downloadEnabled: music.downloadEnabled,
          lastCheck: state.lastCheck,
        }),
        get lastCheck() {
          return state.lastCheck;
        },
        set lastCheck(value) {
          state.lastCheck = value;
        },
      },
    });
  } else {
    console.log("[panel] off: PANEL_ENABLED=false");
  }

  console.log(`[music] ${music.list().length} local track(s) in ${config.music.dir}`);

  const shutdown = async () => {
    tracker.stopAutoFlush();
    tracker.flush();
    tracker.save();
    if (telegram) {
      try {
        await telegram.bot.stop();
      } catch (err) {
        console.error("[telegram] stop failed:", err.message);
      }
    }
    if (ts3) {
      try {
        ts3.removeAllListeners("close");
        await ts3.quit();
      } catch (err) {
        console.error("[ts3] stop failed:", err.message);
      }
    }
    process.exit(0);
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
