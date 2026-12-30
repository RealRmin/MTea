const path = require("path");
const { Telegraf, Markup } = require("telegraf");
const { Player } = require("../music/player");
const { isUrl } = require("../music/sources");

const MAX_MESSAGE = 3500;

const helpText = [
  "سلام! من ربات MTEA هستم.",
  "",
  "🎵 آهنگ‌های لوکال:",
  "/songs — فهرست آهنگ‌ها با شماره",
  "یک شماره بفرستید — همان آهنگ ارسال می‌شود",
  "",
  "🔎 آهنگ از اینترنت:",
  "/song اسم آهنگ — از SoundCloud پیدا و دانلود می‌کند",
  "/search متن — جست‌وجو در لوکال و SoundCloud",
  "لینک آهنگ یا پلی‌لیست را بفرستید — دانلود و ارسال می‌شود",
  "",
  "⏯ صف پخش:",
  "/next، /shuffle، /pause، /resume، /stop",
  "",
  "📊 حضور:",
  "/report — گزارش حضور امروز TeamSpeak",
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

function createTelegramBot({ config, tracker, music }) {
  const { token, adminChatIds } = config.telegram;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is empty");

  const bot = new Telegraf(token);
  const player = new Player(music.list());
  const allowed = new Set(adminChatIds);

  function refreshTracks() {
    player.setTracks(music.list());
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

  async function sendFileAt(ctx, file, note = "") {
    const caption = [`🎵 ${file.title}`, note].filter(Boolean).join("\n");
    await ctx.telegram.sendAudio(
      ctx.chat.id,
      { source: file.path, filename: path.basename(file.path) },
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
    await sendFileAt(ctx, track);
  }

  async function playNext(ctx, note = "") {
    refreshTracks();
    const track = player.next(ctx.chat.id);
    if (!track) return ctx.reply("صف پخش خالی است. اول یک شماره بفرستید.");
    await sendFileAt(ctx, track, note);
  }

  async function sendDownloads(ctx, files, source = "") {
    const note = source ? `از ${source}` : "";
    for (const file of files) await sendFileAt(ctx, file, note);
  }

  async function handleLink(ctx, url) {
    if (!music.downloadEnabled) return ctx.reply("دانلود آنلاین خاموش است (DOWNLOAD_ENABLED=false).");
    await ctx.reply("⏳ در حال دانلود… این کار کمی طول می‌کشد.");
    try {
      const files = await music.fetchLink(url);
      refreshTracks();
      await sendDownloads(ctx, files, files.length > 1 ? "پلی‌لیست" : "");
      if (files.length > 1) await ctx.reply(`✅ ${files.length} آهنگ دانلود و ارسال شد.`);
    } catch (err) {
      await ctx.reply(`❌ دانلود نشد: ${err.message}`);
    }
  }

  async function handleSongQuery(ctx, query) {
    if (!music.downloadEnabled) return ctx.reply("دانلود آنلاین خاموش است (DOWNLOAD_ENABLED=false).");
    const local = music.searchLocal(query);
    if (local.length > 0) {
      refreshTracks();
      const track = player.find(local[0].number);
      if (track) await player.play(ctx.chat.id, track.number);
      return sendFileAt(ctx, local[0], "از کتابخانه");
    }
    await ctx.reply(`⏳ «${query}» را در SoundCloud پیدا می‌کنم…`);
    try {
      const { files, source } = await music.fetchByQuery(query);
      await sendDownloads(ctx, files, source);
    } catch (err) {
      await ctx.reply(`❌ پیدا یا دانلود نشد: ${err.message}`);
    }
  }

  async function handleSearch(ctx, query) {
    const local = music.searchLocal(query);
    const lines = [`🔎 «${query}»`];
    if (local.length > 0) {
      lines.push("", "در کتابخانه:");
      for (const track of local.slice(0, 10)) lines.push(`${track.number}. ${track.title}`);
    }
    if (music.downloadEnabled) {
      try {
        const online = await music.searchOnline(query, { limit: 5 });
        if (online.length > 0) {
          lines.push("", "در SoundCloud (لینک را بفرستید یا /song را بزنید):");
          for (const item of online) lines.push(`• ${item.title}\n  ${item.url}`);
        }
      } catch (err) {
        lines.push("", `جست‌وجوی آنلاین کار نکرد: ${err.message}`);
      }
    }
    if (lines.length === 1) lines.push("", "چیزی پیدا نشد.");
    for (const chunk of chunkLines(lines)) await ctx.reply(chunk, { disable_web_page_preview: true });
  }

  bot.start((ctx) => ctx.reply(helpText));
  bot.help((ctx) => ctx.reply(helpText));

  bot.command(["songs", "music", "list"], sendTrackList);

  bot.command("play", (ctx) => {
    const arg = (ctx.message.text || "").split(/\s+/).slice(1).join(" ").trim();
    if (!arg) return ctx.reply("شماره یا اسم آهنگ را بعد از دستور بنویسید. مثال: /play 2");
    if (/^\d{1,4}$/.test(arg)) return playNumber(ctx, Number(arg));
    return handleSongQuery(ctx, arg);
  });

  bot.command(["song", "download", "dl"], (ctx) => {
    const query = (ctx.message.text || "").split(/\s+/).slice(1).join(" ").trim();
    if (!query) return ctx.reply("اسم آهنگ را بنویسید. مثال: /song esfand");
    if (isUrl(query)) return handleLink(ctx, query);
    return handleSongQuery(ctx, query);
  });

  bot.command("search", (ctx) => {
    const query = (ctx.message.text || "").split(/\s+/).slice(1).join(" ").trim();
    if (!query) return ctx.reply("متن جست‌وجو را بنویسید. مثال: /search esfand");
    return handleSearch(ctx, query);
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
        ? `▶️ صف پخش ادامه دارد: «${session.current.title}».\nدکمه‌ی بعدی را بزنید.`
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
    if (!text || text.startsWith("/")) return;
    if (isUrl(text)) return handleLink(ctx, text);
    if (/^\d{1,4}$/.test(text)) return playNumber(ctx, Number(text));
    return undefined;
  });

  async function sendAudioToAdmins(files, note = "") {
    if (adminChatIds.length === 0) return 0;
    let sent = 0;
    for (const chatId of adminChatIds) {
      for (const file of files) {
        try {
          await bot.telegram.sendAudio(
            chatId,
            { source: file.path, filename: path.basename(file.path) },
            { caption: [`🎵 ${file.title}`, note].filter(Boolean).join("\n") }
          );
          sent += 1;
        } catch (err) {
          console.error(`[telegram] cannot send to ${chatId}: ${err.message}`);
        }
      }
    }
    return sent;
  }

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

  return { bot, sendReport, sendAudioToAdmins };
}

module.exports = { createTelegramBot, playerKeyboard, helpText };
