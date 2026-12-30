const { TeamSpeak } = require("ts3-nodejs-library");

const SERVER_QUERY_TYPE = 1;

function isQueryClient(client) {
  return Number(client && client.type) === SERVER_QUERY_TYPE;
}

function clientGroups(client) {
  const raw = client && client.servergroups;
  if (Array.isArray(raw)) return raw.map(String);
  return String(raw || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function matchesSupportChannel(channelName, patterns) {
  const name = String(channelName || "").toLowerCase();
  if (!name) return false;
  return patterns.some((pattern) => name.includes(pattern.toLowerCase()));
}

/**
 * Starts the TeamSpeak part: presence group, helper pokes, attendance tracking.
 * Returns the TeamSpeak client so the caller can shut it down.
 */
async function startTs3Bot({ config, tracker, commands, log = console.log }) {
  const cfg = config.ts3;
  const connectParams = {
    host: cfg.host,
    queryport: cfg.queryPort,
    username: cfg.username,
    password: cfg.password,
    nickname: cfg.nickname,
  };
  if (cfg.serverPort) connectParams.serverport = cfg.serverPort;

  const ts3 = await TeamSpeak.connect(connectParams);
  log(`[ts3] connected to ${cfg.host}:${cfg.queryPort}`);

  let presenceGroupId = cfg.presenceGroupId || "";
  if (!presenceGroupId && cfg.presenceGroupName) {
    const group = await ts3.getServerGroupByName(cfg.presenceGroupName).catch(() => undefined);
    if (group) presenceGroupId = String(group.sgid);
    else log(`[ts3] presence group "${cfg.presenceGroupName}" not found`);
  }

  const helperGroupIds = new Set(cfg.helperGroupIds.map(String));
  for (const name of cfg.helperGroupNames) {
    const group = await ts3.getServerGroupByName(name).catch(() => undefined);
    if (group) helperGroupIds.add(String(group.sgid));
    else log(`[ts3] helper group "${name}" not found`);
  }
  if (helperGroupIds.size === 0) log("[ts3] no helper group configured, support pokes are off");
  if (!presenceGroupId) log("[ts3] no presence group configured, presence group sync is off");

  if (presenceGroupId && helperGroupIds.has(presenceGroupId)) {
    log("[ts3] warning: the presence group is also a helper group");
  }

  const lastPoke = new Map();

  async function addPresenceGroup(client) {
    if (!presenceGroupId) return;
    if (clientGroups(client).includes(presenceGroupId)) return;
    await client.addGroups(presenceGroupId);
  }

  async function removePresenceGroup(client) {
    if (!presenceGroupId || !client.databaseId) return;
    await ts3.clientDelServerGroup(String(client.databaseId), presenceGroupId);
  }

  async function channelNameOf(client) {
    if (client.channel && client.channel.name) return client.channel.name;
    if (client.channelName) return client.channelName;
    if (client.channelId) {
      const channel = await ts3.getChannelById(client.channelId).catch(() => undefined);
      if (channel) return channel.name;
    }
    return "";
  }

  async function pokeHelpers(client, channelName) {
    if (helperGroupIds.size === 0) return;
    if (!matchesSupportChannel(channelName, cfg.supportChannelPatterns)) return;

    const key = `${client.databaseId}:${channelName}`;
    const now = Date.now();
    const cooldown = cfg.pokeCooldownSeconds * 1000;
    if (now - (lastPoke.get(key) || 0) < cooldown) return;
    lastPoke.set(key, now);

    let clients = [];
    try {
      clients = await ts3.clientList();
    } catch (err) {
      log(`[ts3] cannot list clients: ${err.message}`);
      return;
    }

    const helpers = clients.filter(
      (item) =>
        !isQueryClient(item) &&
        String(item.clid) !== String(client.clid) &&
        clientGroups(item).some((group) => helperGroupIds.has(group))
    );

    if (helpers.length === 0) {
      log(`[ts3] ${client.nickname} needs help in "${channelName}" but no helper is online`);
      return;
    }

    const message = cfg.pokeMessage
      .replace(/{user}/g, client.nickname || "یک کاربر")
      .replace(/{channel}/g, channelName);

    await Promise.all(
      helpers.map((helper) =>
        helper.poke(message).catch((err) => {
          log(`[ts3] cannot poke ${helper.nickname}: ${err.message}`);
        })
      )
    );
    log(`[ts3] poked ${helpers.length} helper(s) for ${client.nickname} in "${channelName}"`);
  }

  async function syncOnline() {
    let clients = [];
    try {
      clients = await ts3.clientList();
    } catch (err) {
      log(`[ts3] cannot list clients on sync: ${err.message}`);
      return;
    }
    for (const client of clients) {
      if (isQueryClient(client)) continue;
      tracker.startSession(client.uniqueIdentifier, client.nickname);
      if (presenceGroupId) {
        await addPresenceGroup(client).catch((err) => {
          log(`[ts3] cannot add presence group to ${client.nickname}: ${err.message}`);
        });
      }
    }
    log(`[ts3] synced ${clients.filter((client) => !isQueryClient(client)).length} online client(s)`);
  }

  async function onConnect(client) {
    if (!client || isQueryClient(client)) return;
    tracker.startSession(client.uniqueIdentifier, client.nickname);
    await addPresenceGroup(client).catch((err) => {
      log(`[ts3] cannot add presence group to ${client.nickname}: ${err.message}`);
    });
    await pokeHelpers(client, await channelNameOf(client));
  }

  async function onMove(client, channel) {
    if (!client || isQueryClient(client)) return;
    const channelName = channel && channel.name ? channel.name : await channelNameOf(client);
    await pokeHelpers(client, channelName);
  }

  async function onDisconnect(client) {
    if (!client || isQueryClient(client)) return;
    tracker.endSession(client.uniqueIdentifier);
    await removePresenceGroup(client).catch((err) => {
      log(`[ts3] cannot remove presence group from ${client.nickname}: ${err.message}`);
    });
  }

  ts3.on("clientconnect", (event) => {
    onConnect(event.client).catch((err) => log(`[ts3] join handler error: ${err.message}`));
  });

  ts3.on("clientmoved", (event) => {
    onMove(event.client, event.channel).catch((err) => log(`[ts3] move handler error: ${err.message}`));
  });

  ts3.on("clientdisconnect", (event) => {
    onDisconnect(event.client).catch((err) => log(`[ts3] leave handler error: ${err.message}`));
  });

  async function onTextMessage(invoker, msg) {
    if (!invoker || isQueryClient(invoker)) return;
    const text = String(msg || "").trim();
    if (!text) return;
    log(`[ts3] ${invoker.nickname}: ${text}`);
    if (!commands) return;
    let answer = "";
    try {
      answer = await commands.handleText(text, invoker);
    } catch (err) {
      answer = `خطا: ${err.message}`;
    }
    if (!answer) return;
    await ts3.sendTextMessage(invoker.clid, 1, String(answer).slice(0, 1000)).catch((err) => {
      log(`[ts3] cannot answer ${invoker.nickname}: ${err.message}`);
    });
  }

  ts3.on("textmessage", (event) => {
    onTextMessage(event.invoker, event.msg).catch((err) => log(`[ts3] chat handler error: ${err.message}`));
  });

  ts3.on("error", (err) => log(`[ts3] error: ${err.message}`));

  ts3.on("close", async () => {
    log("[ts3] connection closed, reconnecting...");
    try {
      await ts3.reconnect(-1, 1000);
      log("[ts3] reconnected");
      await syncOnline();
    } catch (err) {
      log(`[ts3] reconnect failed: ${err.message}`);
    }
  });

  await syncOnline();

  return ts3;
}

module.exports = { startTs3Bot, isQueryClient, matchesSupportChannel };
