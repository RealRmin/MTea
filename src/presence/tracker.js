const { readJson, writeJson } = require("../lib/store");

const KEEP_DAYS = 120;

function dateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours > 0) return `${hours} ساعت و ${minutes} دقیقه`;
  if (minutes > 0) return `${minutes} دقیقه`;
  return "کمتر از 1 دقیقه";
}

/**
 * Keeps online sessions in memory and adds their time to the JSON store
 * once per flush. A report also includes clients that are still online.
 */
class PresenceTracker {
  constructor({ dataFile, trackedUids = [], trackedNames = [], now = () => new Date() }) {
    this.dataFile = dataFile;
    this.trackedUids = trackedUids.filter(Boolean);
    this.trackedNames = trackedNames.filter(Boolean);
    this.now = now;
    this.open = new Map();
    this.timer = null;
    this.data = readJson(dataFile, { days: {} });
    if (!this.data || typeof this.data !== "object") this.data = { days: {} };
    if (!this.data.days) this.data.days = {};
  }

  get trackedOnly() {
    return this.trackedUids.length > 0 || this.trackedNames.length > 0;
  }

  get isOnline() {
    return this.open.size;
  }

  dayEntry(date = dateKey(this.now())) {
    if (!this.data.days[date]) this.data.days[date] = {};
    return this.data.days[date];
  }

  entryFor(uid, name, date) {
    const day = this.dayEntry(date);
    if (!day[uid]) {
      day[uid] = { name: name || uid, seconds: 0, sessions: 0 };
    }
    if (name) day[uid].name = name;
    return day[uid];
  }

  startSession(uid, name) {
    if (!uid) return;
    const existing = this.open.get(uid);
    if (existing) {
      if (name) existing.name = name;
      return;
    }
    const entry = this.entryFor(uid, name, dateKey(this.now()));
    entry.sessions += 1;
    entry.lastJoin = this.now().toISOString();
    this.open.set(uid, { name: name || uid, startedAt: this.now() });
    this.save();
  }

  endSession(uid) {
    if (!uid) return;
    const session = this.open.get(uid);
    if (!session) return;
    this.open.delete(uid);
    this.addSeconds(uid, session.name, (this.now() - session.startedAt) / 1000);
    const entry = this.entryFor(uid, session.name, dateKey(this.now()));
    entry.lastSeen = this.now().toISOString();
    this.save();
  }

  addSeconds(uid, name, seconds) {
    if (!uid || !Number.isFinite(seconds) || seconds <= 0) return;
    const entry = this.entryFor(uid, name, dateKey(this.now()));
    entry.seconds += Math.round(seconds);
    entry.lastSeen = this.now().toISOString();
  }

  flush() {
    const now = this.now();
    let changed = false;
    for (const [uid, session] of this.open.entries()) {
      const seconds = (now - session.startedAt) / 1000;
      if (seconds >= 1) {
        this.addSeconds(uid, session.name, seconds);
        session.startedAt = now;
        changed = true;
      }
    }
    if (changed) this.save();
    return changed;
  }

  startAutoFlush(intervalMs = 60000) {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.flush();
      this.prune();
    }, intervalMs);
    this.timer.unref();
  }

  stopAutoFlush() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  prune() {
    const keys = Object.keys(this.data.days).sort();
    if (keys.length <= KEEP_DAYS) return;
    for (const key of keys.slice(0, keys.length - KEEP_DAYS)) {
      delete this.data.days[key];
    }
    this.save();
  }

  save() {
    writeJson(this.dataFile, this.data);
  }

  todaySeconds(uid) {
    const day = this.data.days[dateKey(this.now())] || {};
    return day[uid] ? day[uid].seconds : 0;
  }

  isTracked(uid, name) {
    if (!this.trackedOnly) return true;
    if (uid && this.trackedUids.includes(uid)) return true;
    if (name) {
      const lower = name.toLowerCase();
      return this.trackedNames.some((item) => item.toLowerCase() === lower);
    }
    return false;
  }

  /**
   * Builds a plain text report for one day.
   * When a tracked list exists, everyone on it is shown, including absent ones.
   */
  report(date = dateKey(this.now())) {
    this.flush();
    const day = this.data.days[date] || {};
    const rows = [];

    if (this.trackedOnly) {
      const usedUids = new Set();
      for (const name of this.trackedNames) {
        const lower = name.toLowerCase();
        const match = Object.entries(day).find(
          ([uid, entry]) => !usedUids.has(uid) && String(entry.name || "").toLowerCase() === lower
        );
        if (match) {
          usedUids.add(match[0]);
          rows.push({ name: match[1].name, ...match[1], present: true });
        } else {
          rows.push({ name, seconds: 0, sessions: 0, present: false });
        }
      }
      for (const uid of this.trackedUids) {
        if (usedUids.has(uid)) continue;
        const entry = day[uid];
        if (entry) {
          usedUids.add(uid);
          rows.push({ name: entry.name, ...entry, present: true });
        } else {
          const session = this.open.get(uid);
          rows.push({ name: session ? session.name : uid, seconds: 0, sessions: 0, present: false });
        }
      }
    } else {
      for (const entry of Object.values(day)) {
        rows.push({ name: entry.name, ...entry, present: true });
      }
    }

    rows.sort((a, b) => {
      if (a.present !== b.present) return a.present ? -1 : 1;
      return (b.seconds || 0) - (a.seconds || 0);
    });

    const header = `📊 گزارش حضور TeamSpeak\nتاریخ: ${date}\n`;
    if (rows.length === 0) return `${header}\nامروز هنوز حضوری ثبت نشده است.`;

    const lines = rows.map((row) => {
      if (!row.present) {
        return `❌ ${row.name} — غایب`;
      }
      const times = row.sessions > 1 ? ` — ${row.sessions} بار ورود` : "";
      return `✅ ${row.name} — ${formatDuration(row.seconds || 0)}${times}`;
    });

    const total = rows.reduce((sum, row) => sum + (row.present ? row.seconds || 0 : 0), 0);
    const presentCount = rows.filter((row) => row.present).length;
    const footer = `\nحاضر: ${presentCount} از ${rows.length}\nمجموع حضور: ${formatDuration(total)}`;

    return `${header}\n${lines.join("\n")}\n${footer}`;
  }
}

module.exports = { PresenceTracker, dateKey, formatDuration };
