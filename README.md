# MTEA Bot

یک برنامه که روی VPS یا هر سروری اجرا می‌شود. سه بخش دارد و هر سه اختیاری‌اند:

1. **TeamSpeak** — گروه حضور می‌دهد، وقتی کسی وارد چنل پشتیبانی شود به هلپرها پوک می‌زند، حضور روزانه را ثبت و گزارش می‌کند، و در چت دستور می‌گیرد.
2. **تلگرام** — آهنگ لوکال و آهنگ از SoundCloud می‌فرستد. اگر توکن نداشته باشد، خاموش می‌ماند و بقیه‌ی برنامه کار می‌کند.
3. **پنل وب** — صفحه‌ای با دکمه‌ی «تست همه‌چیز» و بخش آموزش.

---

## شروع سریع روی VPS

```bash
sudo apt update
sudo apt install -y nodejs npm ffmpeg yt-dlp
git clone <آدرس-این-ریپو> mtea
cd mtea
bash setup.sh
nano .env
npm start
```

بعد در مرورگر باز کنید: `http://IP-سرور:8080` (برای باز شدن از بیرون `PANEL_HOST=0.0.0.0` بگذارید) و دکمه‌ی **شروع تست** را بزنید.

`yt-dlp` و `ffmpeg` لازم نیستند، ولی بدون آن‌ها فقط آهنگ‌های لوکال کار می‌کند.

---

## پنل وب

| بخش | کار |
| --- | --- |
| تست و وضعیت | همه‌ی تنظیمات را چک می‌کند: نسخه‌ی Node، فولدرها، توکن تلگرام، اتصال TeamSpeak، yt-dlp و ffmpeg. اگر همه سالم باشد پیام «همه‌چیز بدون مشکل است» می‌دهد. |
| آموزش | همان راهنمای داخل برنامه: نصب، `.env`، دستورهای TeamSpeak و تلگرام، سورس‌ها. |

آدرس‌ها:

- `GET /` — صفحه‌ی پنل
- `POST /api/test` — اجرای تست (همان دکمه)
- `GET /api/status` — وضعیت به شکل JSON

اگر می‌خواهید صفحه با رمز باز شود، `PANEL_KEY=یک-رمز` بگذارید و با `http://IP:8080/?key=یک-رمز` وارد شوید.
برای خاموش کردن پنل: `PANEL_ENABLED=false`.

---

## اجرای دائمی روی VPS

```bash
sudo cp deploy/mtea.service /etc/systemd/system/mtea.service
sudo nano /etc/systemd/system/mtea.service   # WorkingDirectory و مسیر node را چک کنید
sudo systemctl daemon-reload
sudo systemctl enable --now mtea
sudo systemctl status mtea
journalctl -u mtea -f
```

---

## تنظیمات (`.env`)

همه اختیاری‌اند. هر چیزی که خالی بماند، آن بخش خاموش می‌شود و برنامه باز هم اجرا می‌شود.

### تلگرام (اختیاری)

```env
TELEGRAM_BOT_TOKEN=123456:ABC...
TELEGRAM_ADMIN_CHAT_IDS=11111111
```

- توکن را از [@BotFather](https://t.me/BotFather) بگیرید (`/newbot`).
- شناسه‌ی چت خود را از [@userinfobot](https://t.me/userinfobot) بگیرید.
- اگر `TELEGRAM_BOT_TOKEN` خالی باشد: نه خطا می‌دهد، نه بسته می‌شود. فقط می‌نویسد `[telegram] off`.
- اگر `TELEGRAM_ADMIN_CHAT_IDS` خالی باشد، ربات برای همه باز است و گزارش فقط در کنسول چاپ می‌شود.

### TeamSpeak (اختیاری)

```env
TS3_HOST=آدرس-سرور
TS3_QUERY_PORT=10011
TS3_QUERY_USER=bot
TS3_QUERY_PASSWORD=رمز
TS3_PRESENCE_GROUP_NAME=Present
TS3_HELPER_GROUP_NAMES=Helper
```

1. در TeamSpeak دو گروه سرور بسازید: `Present` (به همه‌ی آنلاین‌ها داده می‌شود) و `Helper` (پوک می‌گیرد).
2. یک لاگین ServerQuery بسازید: `Tools ▸ ServerQuery Login`.
3. این دسترسی‌ها را به اکانت کوئری بدهید: `b_client_list`, `b_client_poke`, `b_virtualserver_servergroup_list`, `b_virtualserver_servergroup_client_list`, `b_servergroup_add_client`, `b_servergroup_del_client`, `b_client_sendtextmessage`.

اگر `TS3_HOST` خالی باشد یا `TS3_ENABLED=false`، بخش TeamSpeak خاموش می‌شود.

### موسیقی

```env
MUSIC_DIR=music
DOWNLOAD_ENABLED=true
DOWNLOAD_DIR=music/downloads
MAX_PLAYLIST_TRACKS=10
```

---

## آهنگ‌ها

### تلگرام

| کار | دستور |
| --- | --- |
| فهرست آهنگ‌های لوکال | `/songs` |
| ارسال آهنگ شماره ۳ | `/play 3` یا فقط `3` |
| پیدا کردن و دانلود آهنگ از SoundCloud | `/song esfand` |
| جست‌وجو در لوکال و SoundCloud | `/search esfand` |
| دانلود از لینک آهنگ یا پلی‌لیست | لینک را بفرستید |
| بعدی / شافل / توقف / ادامه / پایان | `/next` `/shuffle` `/pause` `/resume` `/stop` |
| گزارش حضور امروز | `/report` |

### TeamSpeak

در چت سرور یا چت خصوصی ربات بنویسید (علامت `!` اختیاری است):

| کار | دستور |
| --- | --- |
| راهنما | `!help` |
| دانلود و فرستادن آهنگ | `!play esfand` یا `!play https://soundcloud.com/...` |
| جست‌وجو | `!search esfand` |
| فهرست لوکال | `!songs` |
| گزارش حضور | `!report` |

جواب دستور به‌صورت پیام خصوصی برای خودتان می‌آید. آهنگ دانلودشده هم به تلگرام (چت‌های ادمین) فرستاده می‌شود.

**چرا پوک کار نمی‌کند؟** سرور TeamSpeak پوک را به اکانت ServerQuery نمی‌رساند. برای همین کنترل از راه چت است، نه پوک. ربات خودش می‌تواند پوک بزند (پوک هلپرها کار می‌کند).

---

## سورس‌ها

| سورس | وضعیت |
| --- | --- |
| فولدر `music/` | همیشه کار می‌کند |
| SoundCloud (جست‌وجو و لینک) | با `yt-dlp` کار می‌کند |
| YouTube ، Bandcamp و بیشتر سایت‌ها (لینک) | با `yt-dlp` کار می‌کند |
| لینک مستقیم فایل صوتی | کار می‌کند |
| Spotify | فقط لینک است. Spotify فایل صوتی نمی‌دهد، پس معمولاً کار نمی‌کند. |

محدودیت‌ها:

- تلگرام فایل بزرگ‌تر از ۵۰ مگابایت را از ربات قبول نمی‌کند.
- دانلود پلی‌لیست تا `MAX_PLAYLIST_TRACKS` آهنگ.
- SoundCloud و YouTube گاهی محدودیت می‌گذارند. اگر دانلود نشد، `yt-dlp -U` را بزنید.

---

## گزارش حضور

- ورود و خروج همه در `data/presence.json` ثبت می‌شود.
- `TRACKED_NAMES` یا `TRACKED_UIDS` لیست ثابت افراد را مشخص می‌کند. این افراد حتی اگر غایب باشند در گزارش می‌آیند.
- اگر هر دو خالی باشند، گزارش همه‌ی افراد آن روز را نشان می‌دهد.
- ساعت گزارش: `PRESENCE_REPORT_HOUR` و `PRESENCE_REPORT_MINUTE` (به وقت سیستم).
- تاریخ‌های قدیمی‌تر از ۱۲۰ روز خودشان پاک می‌شوند.
- فولدر `data/` در گیت نیست.

---

## Codespaces (ماشین موقت گیت‌هاب)

1. ریپو را در گیت‌هاب باز کنید، **Code ▸ Codespaces ▸ Create codespace**.
2. `bash setup.sh && npm start`.
3. پنل روی پورت ۸۰۸۰ بالا می‌آید. Codespaces خودش لینک پورت را نشان می‌دهد.

`.env` در گیت نیست. برای اینکه هر بار پر نکنید، در **Settings ▸ Codespaces ▸ Secrets** این‌ها را بسازید: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_CHAT_IDS`, `TS3_HOST`, `TS3_QUERY_USER`, `TS3_QUERY_PASSWORD`.

---

## نکته‌ها

- **پخش داخل ویس‌چت:** Telegram Bot API و ServerQuery نمی‌توانند صدا پخش کنند. ربات آهنگ را دانلود و به‌صورت فایل صوتی می‌فرستد.
- **گروه Present روی خروج:** ربات فقط گروهی را برمی‌دارد که در تنظیمات آمده. برای همین یک گروه جدا بسازید.
- **رمزها:** فایل `.env` را کامیت نکنید. در `.gitignore` هست.

---

## ساختار پروژه

```
setup.sh                  نصب یک‌مرحله‌ای
deploy/mtea.service       یونیت systemd برای VPS
src/index.js              نقطه‌ی شروع، همه بخش‌ها اختیاری
src/config.js             خواندن .env
src/web/panel.js          پنل وب: تست و آموزش
src/ts3/bot.js            گروه حضور، پوک، ثبت ورود و خروج، دستورهای چت
src/presence/tracker.js   ذخیره و گزارش حضور
src/telegram/bot.js       دستورها و دکمه‌های تلگرام
src/music/service.js      کتابخانه، جست‌وجوی آنلاین، تست سلامت
src/music/sources.js      yt-dlp: جست‌وجو و دانلود
src/music/library.js      فهرست و جست‌وجوی فایل‌های لوکال
src/music/player.js       صف پخش
music/                    آهنگ‌های شما
music/downloads/          آهنگ‌های دانلودشده
data/                     ذخیره‌ی حضور (ساخته می‌شود)
```
