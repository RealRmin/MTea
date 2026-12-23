const config = require("./config");
const { PresenceTracker, dateKey } = require("./presence/tracker");
const { createTelegramBot } = require("./telegram/bot");
const { startTs3Bot } = require("./ts3/bot");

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

async function main() {
  if (!config.telegram.token) {
    console.error("TELEGRAM_BOT_TOKEN is empty. Copy .env.example to .env and fill it.");
    process.exit(1);
  }

  const tracker = new PresenceTracker({
    dataFile: config.presence.dataFile,
    trackedUids: config.presence.trackedUids,
    trackedNames: config.presence.trackedNames,
  });
  tracker.startAutoFlush(60000);

  const { bot, sendReport } = createTelegramBot({ config, tracker });
  await bot.launch();
  console.log("[telegram] bot started");

  startReportScheduler({
    tracker,
    sendReport,
    hour: config.presence.reportHour,
    minute: config.presence.reportMinute,
  });

  if (config.ts3.enabled) {
    startTs3Bot({ config, tracker }).catch((err) => {
      console.error(`[ts3] start failed: ${err.message}`);
      console.error("[ts3] the Telegram bot keeps running; check the query login and port.");
    });
  } else {
    console.log("[ts3] disabled by TS3_ENABLED=false");
  }

  const shutdown = async () => {
    tracker.stopAutoFlush();
    tracker.flush();
    tracker.save();
    try {
      await bot.stop();
    } catch (err) {
      console.error("[telegram] stop failed:", err.message);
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
