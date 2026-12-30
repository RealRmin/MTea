const http = require("http");
const { runChecks } = require("../music/service");

const TUTORIAL = [
  {
    title: "۱. نصب روی VPS",
    lines: [
      "سرور لینوکس با Node.js 18 یا بالاتر بردارید.",
      "sudo apt update && sudo apt install -y nodejs npm ffmpeg yt-dlp",
      "git clone <آدرس ریپو> mtea && cd mtea",
      "bash setup.sh",
    ],
  },
  {
    title: "۲. پر کردن .env",
    lines: [
      "nano .env",
      "فقط چیزهایی که می‌خواهید را پر کنید. تلگرام اختیاری است.",
      "برای TeamSpeak: TS3_HOST، TS3_QUERY_USER، TS3_QUERY_PASSWORD.",
      "برای تلگرام: TELEGRAM_BOT_TOKEN از @BotFather.",
      "بعد از هر تغییر ربات را دوباره اجرا کنید.",
    ],
  },
  {
    title: "۳. اجرا",
    lines: [
      "npm start",
      "این پنل روی PANEL_HOST:PANEL_PORT بالا می‌آید.",
      "برای اجرای دائمی از systemd استفاده کنید: فایل deploy/mtea.service را در README ببینید.",
    ],
  },
  {
    title: "۴. دستورها در TeamSpeak",
    lines: [
      "در چت سرور یا چت خصوصی ربات بنویسید:",
      "!help — راهنما",
      "!play اسم آهنگ یا لینک — دانلود و پخش",
      "!search اسم — جست‌وجو در ساندکلود",
      "!songs — لیست آهنگ‌های لوکال",
      "!report — گزارش حضور امروز",
    ],
  },
  {
    title: "۵. دستورها در تلگرام",
    lines: [
      "/start یا /help — راهنما",
      "/songs — لیست شماره‌دار، بعد شماره را بفرستید",
      "/song اسم آهنگ — جست‌وجو و ارسال آهنگ",
      "/search متن — جست‌وجو در لوکال و ساندکلود",
      "لینک آهنگ یا پلی‌لیست را بفرستید تا دانلود و ارسال شود",
      "/next /shuffle /pause /resume /stop /report",
    ],
  },
  {
    title: "۶. سورس‌ها",
    lines: [
      "لوکال: فولدر music/",
      "SoundCloud و YouTube و Bandcamp با yt-dlp",
      "لینک مستقیم فایل صوتی",
      "Spotify فقط لینک است و معمولاً کار نمی‌کند (فایل صوتی نمی‌دهد).",
    ],
  },
];

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function page({ state }) {
  const tutorial = TUTORIAL.map(
    (block) => `
      <section class="card">
        <h2>${escapeHtml(block.title)}</h2>
        <pre>${escapeHtml(block.lines.join("\n"))}</pre>
      </section>`
  ).join("");

  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MTEA Bot</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Segoe UI", Tahoma, sans-serif; background: #0d1117; color: #e6edf3; }
  header { padding: 20px 24px 8px; }
  h1 { margin: 0 0 6px; font-size: 22px; }
  .muted { color: #8b949e; font-size: 13px; }
  .wrap { max-width: 820px; margin: 0 auto; padding: 0 16px 48px; }
  nav { display: flex; gap: 8px; padding: 12px 0; }
  nav button { flex: 0 0 auto; background: #161b22; color: #e6edf3; border: 1px solid #30363d; border-radius: 8px; padding: 8px 14px; cursor: pointer; font-size: 14px; }
  nav button.active { background: #1f6feb; border-color: #1f6feb; }
  .card { background: #161b22; border: 1px solid #30363d; border-radius: 12px; padding: 16px 18px; margin-bottom: 14px; }
  .card h2 { margin: 0 0 10px; font-size: 15px; color: #c9d1d9; }
  pre { margin: 0; white-space: pre-wrap; word-break: break-word; font-family: ui-monospace, Consolas, monospace; font-size: 13px; line-height: 1.7; color: #e6edf3; }
  .pills { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
  .pill { font-size: 12px; border-radius: 999px; padding: 4px 10px; border: 1px solid #30363d; background: #161b22; }
  .pill.on { border-color: #2ea04366; color: #7ee787; }
  .pill.off { border-color: #f8514966; color: #ff7b72; }
  .primary { width: 100%; padding: 13px; font-size: 15px; border-radius: 10px; border: 0; background: #238636; color: #fff; cursor: pointer; }
  .primary:disabled { opacity: .6; cursor: progress; }
  .row { display: flex; gap: 10px; align-items: flex-start; padding: 9px 0; border-bottom: 1px solid #21262d; font-size: 14px; }
  .row:last-child { border-bottom: 0; }
  .badge { flex: 0 0 auto; width: 22px; text-align: center; }
  .name { flex: 0 0 40%; color: #c9d1d9; }
  .detail { flex: 1; color: #8b949e; word-break: break-word; }
  .ok .badge { color: #3fb950; }
  .warn .badge { color: #d29922; }
  .fail .badge { color: #f85149; }
  .skip .badge { color: #6e7681; }
  .summary { margin-top: 12px; font-size: 14px; padding: 12px; border-radius: 10px; }
  .summary.pass { background: #23863622; border: 1px solid #2ea04366; color: #7ee787; }
  .summary.fail { background: #f8514922; border: 1px solid #f8514966; color: #ff7b72; }
  .hidden { display: none; }
  .footer { margin-top: 28px; text-align: center; font-size: 12px; color: #6e7681; }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <h1>MTEA Bot</h1>
    <div class="muted">پنل کنترل، تست و آموزش</div>
  </header>

  <div class="pills">
    <span class="pill ${state.ts3 ? "on" : "off"}">TeamSpeak: ${state.ts3 ? "وصل" : "خاموش"}</span>
    <span class="pill ${state.telegram ? "on" : "off"}">تلگرام: ${state.telegram ? "فعال" : "خاموش (اختیاری)"}</span>
    <span class="pill">آهنگ لوکال: ${state.tracks}</span>
    <span class="pill">yt-dlp: ${state.ytdlp ? "هست" : "نیست"}</span>
  </div>

  <nav>
    <button id="tab-test" class="active">تست و وضعیت</button>
    <button id="tab-guide">آموزش</button>
  </nav>

  <div id="view-test">
    <div class="card">
      <h2>تست همه‌چیز</h2>
      <p class="muted" style="margin:0 0 12px">توکن‌ها، اتصال TeamSpeak، فولدرها و ابزارها را چک می‌کند.</p>
      <button id="run" class="primary">شروع تست</button>
      <div id="results"></div>
    </div>
  </div>

  <div id="view-guide" class="hidden">
    ${tutorial}
  </div>

  <div class="footer">MTEA Bot — ${escapeHtml(state.version)}</div>
</div>
<script>
  const icons = { ok: "✓", warn: "!", fail: "✕", skip: "–" };
  const tabTest = document.getElementById("tab-test");
  const tabGuide = document.getElementById("tab-guide");
  const viewTest = document.getElementById("view-test");
  const viewGuide = document.getElementById("view-guide");
  const runBtn = document.getElementById("run");
  const results = document.getElementById("results");

  function showTab(which) {
    const test = which === "test";
    viewTest.classList.toggle("hidden", !test);
    viewGuide.classList.toggle("hidden", test);
    tabTest.classList.toggle("active", test);
    tabGuide.classList.toggle("active", !test);
  }
  tabTest.addEventListener("click", () => showTab("test"));
  tabGuide.addEventListener("click", () => showTab("guide"));

  function render(data) {
    const rows = data.rows.map((row) =>
      '<div class="row ' + row.status + '">' +
        '<span class="badge">' + (icons[row.status] || "?") + '</span>' +
        '<span class="name">' + escapeHtml(row.name) + '</span>' +
        '<span class="detail">' + escapeHtml(row.detail) + '</span>' +
      '</div>'
    ).join("");
    const summary = data.ok
      ? '<div class="summary pass">همه‌چیز بدون مشکل است. ' + data.rows.length + ' مورد تست شد.</div>'
      : '<div class="summary fail">' + data.failed + ' مورد مشکل دارد. ردیف‌های ✕ را ببینید.</div>';
    results.innerHTML = '<div style="margin-top:14px">' + rows + '</div>' + summary;
  }

  function escapeHtml(text) {
    return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  runBtn.addEventListener("click", async () => {
    runBtn.disabled = true;
    runBtn.textContent = "در حال تست...";
    results.innerHTML = "";
    try {
      const response = await fetch("api/test", { method: "POST" });
      const data = await response.json();
      if (!data || !data.rows) throw new Error(data && data.error ? data.error : "پاسخ نامعتبر");
      render(data);
    } catch (err) {
      results.innerHTML = '<div class="summary fail">تست اجرا نشد: ' + escapeHtml(err.message) + '</div>';
    } finally {
      runBtn.disabled = false;
      runBtn.textContent = "شروع تست";
    }
  });
</script>
</body>
</html>`;
}

function startPanel({ config, music, state }) {
  const panel = config.panel;
  const key = panel.key;

  function authorized(req, url) {
    if (!key) return true;
    if (url.searchParams.get("key") === key) return true;
    return String(req.headers.cookie || "").includes(`mtea_key=${key}`);
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    if (!authorized(req, url)) {
      res.writeHead(401, { "content-type": "text/plain; charset=utf-8" });
      return res.end("PANEL_KEY لازم است. آدرس را با ?key=... باز کنید.");
    }

    if (url.pathname === "/api/status") {
      res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
      return res.end(JSON.stringify(state.current(), null, 2));
    }

    if (url.pathname === "/api/test" && req.method === "POST") {
      try {
        const data = await runChecks({ config, music });
        state.lastCheck = data;
        res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
        return res.end(JSON.stringify(data));
      } catch (err) {
        res.writeHead(500, { "content-type": "application/json; charset=utf-8" });
        return res.end(JSON.stringify({ error: err.message }));
      }
    }

    if (url.pathname === "/" || url.pathname === "/index.html") {
      const html = page({ state: state.current() });
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "set-cookie": key ? `mtea_key=${key}; Path=/; SameSite=Lax` : "mtea=1; Path=/",
      });
      return res.end(html);
    }

    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("not found");
  });

  server.on("error", (err) => {
    console.error(`[panel] cannot start: ${err.message}`);
  });

  server.listen(panel.port, panel.host, () => {
    const shown = panel.host === "0.0.0.0" ? "127.0.0.1" : panel.host;
    console.log(`[panel] open http://${shown}:${panel.port}${key ? `/?key=${key}` : ""}`);
  });

  return server;
}

module.exports = { startPanel, TUTORIAL };
