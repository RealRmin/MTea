const path = require("path");
const { Telegraf, Markup } = require("telegraf");
const { listTracks } = require("../music/library");
const { Player } = require("../music/player");

const MAX_MESSAGE = 3500;

const helpText = [
  "سلام! من ربات MTEA هستم.",
  "",
  "🎵 موسیقی:",
  "/songs — فهرست آهنگ‌های فولدر لوکال",
  "یک شماره بفرستید — همان آهنگ پخش می‌شود",
  "/next — آهنگ بعدی",
  "/shuffle — به‌هم‌ریختن ترتیب پخش",
  "/pause و /resume و /stop — کنترل صف پخش",
  "",
  "📊 حضور:",
  "/report — گزارش حضور امروز اعضای TeamSpeak",
].join("\n");

function chunkLines(lines, max = MAX_MESSAGE) {
  const chunks = [];
  let current = "";
  for (const line of lines) {
    if (current && current.length + line.length + 1 > max) {
      chunks.push(current);
      current = line;
    } else {
      current = current ? `${current}\n${line}` : line;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function playerKeyboard() {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback("⏸ توقف", "music:pause"),
      Markup.button.callback("▶️ ادامه", "music:resume"),
    ],
    [
      Markup.button.callback("⏭ بعدی", "music:next"),
      Markup.button.callback("🔀 شافل", "music:shuffle"),
      Markup.button.callback("⏹ پایان", "music:stop"),
    ],
  ]).reply_markup;
}

function createTelegramBot({ config, tracker }) {
  const { token, adminChatIds } = config.telegram;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is empty");

  const bot = new Telegraf(token);
  const player = new Player(listTracks(config.music.dir, config.music.extensions));
  const allowed = new Set(adminChatIds);

  function refreshTracks() {
    player.setTracks(listTracks(config.music.dir, config.music.extensions));
    return player.tracks;
  }

  bot.use(async (ctx, next) => {
    if (allowed.size === 0) return next();
    const chatId = ctx.chat && String(ctx.chat.id);
    if (chatId && allowed.has(chatId)) return next();
    if (ctx.callbackQuery) return ctx.answerCbQuery("این ربات برای این چت فعال نیست.");
    if (ctx.chat) return ctx.reply("این ربات برای این چت فعال نیست.");
    return next();
  });

  bot.catch((err, ctx) => {
    console.error("[telegram]", err.message);
    if (ctx && ctx.chat) ctx.reply("خطایی رخ داد. دوباره تلاش کنید.").catch(() => {});
  });

  async function sendTrack(ctx, track, note = "") {
    const caption = [`🎵 ${track.title}`, note].filter(Boolean).join("\n");
    await ctx.telegram.sendAudio(
      ctx.chat.id,
      { source: track.path, filename: path.basename(track.path) },
      { caption, reply_markup: playerKeyboard() }
    );
  }

  async function sendTrackList(ctx) {
    const tracks = refreshTracks();
    if (tracks.length === 0) {
      return ctx.reply(
        `هیچ آهنگی در فولدر پیدا نشد:\n${config.music.dir}\n\nفایل mp3 را داخل فولدر بگذارید و /songs را بزنید.`
      );
    }
    const lines = tracks.map((track) => `${track.number}. ${track.title}`);
    const chunks = chunkLines(["🎵 آهنگ‌های موجود:", "", ...lines, "", "شماره را بفرستید تا پخش شود."]);
    for (const chunk of chunks) await ctx.reply(chunk);
  }

  async function playNumber(ctx, number) {
    refreshTracks();
    const track = player.play(ctx.chat.id, number);
    if (!track) {
      return ctx.reply("این شماره در فهرست نیست. /songs را بزنید.");
    }
    await sendTrack(ctx, track);
  }

  async function playNext(ctx, note = "") {
    refreshTracks();
    const track = player.next(ctx.chat.id);
    if (!track) return ctx.reply("صف پخش خالی است. اول یک شماره بفرستید.");
    await sendTrack(ctx, track, note);
  }

  bot.start((ctx) => ctx.reply(helpText));
  bot.help((ctx) => ctx.reply(helpText));

  bot.command(["songs", "music", "list"], sendTrackList);

  bot.command("play", (ctx) => {
    const number = Number((ctx.message.text || "").split(/\s+/)[1]);
    if (!Number.isInteger(number)) return ctx.reply("شماره را بعد از دستور بنویسید. مثال: /play 2");
    return playNumber(ctx, number);
  });

  bot.command("next", (ctx) => playNext(ctx));

  bot.command("shuffle", async (ctx) => {
    const order = player.shuffle(ctx.chat.id);
    if (order.length === 0) return ctx.reply("هیچ آهنگی در فولدر نیست.");
    const preview = order.slice(0, 10).map((track) => `• ${track.title}`);
    return ctx.reply(["🔀 ترتیب پخش عوض شد.", "10 آهنگ بعدی:", ...preview].join("\n"));
  });

  bot.command("pause", (ctx) => {
    const session = player.pause(ctx.chat.id);
    return ctx.reply(
      session.current
        ? `⏸ صف پخش متوقف شد روی «${session.current.title}».\nبا /resume ادامه دهید.`
        : "⏸ صف پخش متوقف شد."
    );
  });

  bot.command("resume", (ctx) => {
    const session = player.resume(ctx.chat.id);
    return ctx.reply(
      session.current
        ? `▶️ صف پخش ادامه دارد: «${session.current.title}».\nدکمهی بعدی را بزنید.`
        : "▶️ صف پخش فعال شد."
    );
  });

  bot.command("stop", (ctx) => {
    player.stop(ctx.chat.id);
    return ctx.reply("⏹ صف پخش پاک شد.");
  });

  bot.command("report", (ctx) => ctx.reply(tracker.report()));

  bot.action(/^music:(pause|resume|next|shuffle|stop)$/, async (ctx) => {
    const action = ctx.match[1];
    await ctx.answerCbQuery();
    if (action === "pause") {
      const session = player.pause(ctx.chat.id);
      return ctx.reply(session.current ? `⏸ متوقف شد روی «${session.current.title}».` : "⏸ صف پخش متوقف شد.");
    }
    if (action === "resume") {
      const session = player.resume(ctx.chat.id);
      return ctx.reply(session.current ? `▶️ ادامه: «${session.current.title}».` : "▶️ صف پخش فعال شد.");
    }
    if (action === "stop") {
      player.stop(ctx.chat.id);
      return ctx.reply("⏹ صف پخش پاک شد.");
    }
    if (action === "shuffle") {
      const order = player.shuffle(ctx.chat.id);
      if (order.length === 0) return ctx.reply("هیچ آهنگی در فولدر نیست.");
      return ctx.reply(`🔀 ترتیب پخش عوض شد. بعدی: «${order[1] ? order[1].title : order[0].title}».`);
    }
    return playNext(ctx);
  });

  bot.on("text", async (ctx) => {
    const text = (ctx.message.text || "").trim();
    if (!/^\d{1,4}$/.test(text)) return;
    await playNumber(ctx, Number(text));
  });

  async function sendReport(text) {
    if (adminChatIds.length === 0) {
      console.log("[report] no admin chat id set, report not sent:\n" + text);
      return 0;
    }
    let sent = 0;
    for (const chatId of adminChatIds) {
      try {
        await bot.telegram.sendMessage(chatId, text);
        sent += 1;
      } catch (err) {
        console.error(`[report] cannot send to ${chatId}: ${err.message}`);
      }
    }
    return sent;
  }

  return { bot, sendReport };
}

module.exports = { createTelegramBot, playerKeyboard };
