function shuffleItems(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Queue state for one chat. The Telegram Bot API cannot pause a sent audio
 * file, so pause stops the queue from moving to the next track.
 */
class Player {
  constructor(tracks = []) {
    this.tracks = tracks;
    this.sessions = new Map();
  }

  setTracks(tracks) {
    this.tracks = tracks;
    for (const session of this.sessions.values()) {
      session.order = session.order.filter((number) => this.find(number));
      if (session.order.length === 0) {
        session.order = this.tracks.map((track) => track.number);
        session.position = -1;
      }
    }
  }

  find(number) {
    return this.tracks.find((track) => track.number === Number(number));
  }

  session(chatId) {
    if (!this.sessions.has(chatId)) {
      this.sessions.set(chatId, {
        order: this.tracks.map((track) => track.number),
        position: -1,
        paused: false,
        current: null,
      });
    }
    return this.sessions.get(chatId);
  }

  play(chatId, number) {
    const track = this.find(number);
    if (!track) return null;
    const session = this.session(chatId);
    if (session.order.length !== this.tracks.length) {
      session.order = this.tracks.map((item) => item.number);
    }
    const position = session.order.indexOf(track.number);
    session.position = position >= 0 ? position : 0;
    session.current = track;
    session.paused = false;
    return track;
  }

  next(chatId) {
    const session = this.session(chatId);
    if (this.tracks.length === 0) return null;
    if (session.order.length === 0) {
      session.order = this.tracks.map((track) => track.number);
      session.position = -1;
    }
    session.position = (session.position + 1) % session.order.length;
    session.current = this.find(session.order[session.position]);
    session.paused = false;
    return session.current;
  }

  shuffle(chatId) {
    const session = this.session(chatId);
    if (this.tracks.length === 0) return [];
    const current = session.current ? session.current.number : null;
    const rest = session.order.filter((number) => number !== current);
    session.order = current === null ? shuffleItems(rest) : [current, ...shuffleItems(rest)];
    session.position = current === null ? -1 : 0;
    return session.order.map((number) => this.find(number)).filter(Boolean);
  }

  pause(chatId) {
    const session = this.session(chatId);
    session.paused = true;
    return session;
  }

  resume(chatId) {
    const session = this.session(chatId);
    session.paused = false;
    return session;
  }

  stop(chatId) {
    const session = this.session(chatId);
    session.paused = false;
    session.position = -1;
    session.current = null;
    session.order = this.tracks.map((track) => track.number);
  }
}

module.exports = { Player, shuffleItems };
