/* ------------------------------------------------------------------
   ais.js — the live feed.

   aisstream.io hands out free API keys and streams AIS over a plain
   WebSocket, which a browser can open directly. That's why this whole
   thing is a static page with no server behind it.

   Your key never leaves your browser: it's kept in localStorage and
   sent only to aisstream.io.
   ------------------------------------------------------------------ */

window.Ais = (function () {
  const cfg = window.CONFIG;
  const KEY_STORE = "solent.aisstream.key";

  let socket = null;
  let reconnectMs = cfg.timings.reconnectMinMs;
  let reconnectTimer = null;
  let wantConnection = false;
  const listeners = { status: [], message: [] };

  const stats = { positions: 0, statics: 0, other: 0, connectedAt: null,
                  lastMessageAt: null, reconnects: 0 };

  /* --- key handling ---------------------------------------------- */
  function getKey() {
    try { return localStorage.getItem(KEY_STORE) || ""; } catch (e) { return ""; }
  }
  function setKey(k) {
    try { localStorage.setItem(KEY_STORE, (k || "").trim()); } catch (e) {}
  }
  function clearKey() {
    try { localStorage.removeItem(KEY_STORE); } catch (e) {}
  }

  /* --- events ----------------------------------------------------- */
  function on(event, fn) { listeners[event].push(fn); }
  function emit(event, payload) { listeners[event].forEach(fn => fn(payload)); }
  function status(state, detail) { emit("status", { state, detail, stats }); }

  /* --- connection -------------------------------------------------- */
  function connect() {
    const key = getKey();
    if (!key) { status("no-key", "Add your aisstream.io API key to go live."); return; }

    wantConnection = true;
    clearTimeout(reconnectTimer);
    if (socket && (socket.readyState === WebSocket.OPEN ||
                   socket.readyState === WebSocket.CONNECTING)) return;

    status("connecting", "Opening the AIS feed…");
    try {
      socket = new WebSocket(cfg.ais.endpoint);
    } catch (e) {
      status("error", "Couldn't open the connection: " + e.message);
      scheduleReconnect();
      return;
    }

    socket.addEventListener("open", () => {
      reconnectMs = cfg.timings.reconnectMinMs;
      stats.connectedAt = Date.now();
      const [sw, ne] = cfg.boundingBox;
      socket.send(JSON.stringify({
        APIKey: key,
        BoundingBoxes: [[sw, ne]],           // [[lat, lon] SW, [lat, lon] NE]
        FilterMessageTypes: cfg.ais.messageTypes
      }));
      // Deliberately not "live" yet: the socket being open proves only that
      // aisstream accepted the connection, not that it accepted the key or
      // the subscription. The first message is what proves that.
      status("waiting", "Connected — waiting for the first AIS report…");
    });

    socket.addEventListener("message", ev => {
      const first = !stats.lastMessageAt;
      stats.lastMessageAt = Date.now();
      if (first) status("live", "Listening to the Solent.");
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }

      // aisstream reports its own problems as a plain {error: "..."}.
      if (msg.error) {
        status("error", String(msg.error));
        return;
      }
      handle(msg);
    });

    socket.addEventListener("close", ev => {
      socket = null;
      if (!wantConnection) { status("stopped", "Feed stopped."); return; }
      // 1006 with nothing received almost always means a bad key.
      const hint = stats.lastMessageAt
        ? "Connection dropped — reconnecting…"
        : "Connection closed before any data arrived. Check the API key.";
      stats.reconnects++;
      status("reconnecting", hint);
      scheduleReconnect();
    });

    socket.addEventListener("error", () => {
      // The close handler does the reconnecting; this fires first and
      // carries no useful detail in browsers.
    });
  }

  function scheduleReconnect() {
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => { if (wantConnection) connect(); }, reconnectMs);
    reconnectMs = Math.min(reconnectMs * 2, cfg.timings.reconnectMaxMs);
  }

  function disconnect() {
    wantConnection = false;
    clearTimeout(reconnectTimer);
    if (socket) { socket.close(); socket = null; }
    status("stopped", "Feed stopped.");
  }

  /* --- turning a message into a ship ------------------------------- */
  function handle(msg) {
    const type = msg.MessageType;
    const body = msg.Message && msg.Message[type];
    if (!body) { stats.other++; return; }

    // MetaData is where aisstream puts the MMSI and a timestamp; the
    // message body carries UserID, which is the same number.
    const meta = msg.MetaData || {};
    const mmsi = body.UserID || meta.MMSI || meta.mmsi;
    if (!mmsi) { stats.other++; return; }

    const when = parseTime(meta.time_utc) || Date.now();

    if (type === "PositionReport" || type === "StandardClassBPositionReport") {
      if (body.Latitude == null || Math.abs(body.Latitude) > 90) { stats.other++; return; }
      window.Fleet.applyPosition(mmsi, body, when);
      // Class B position reports carry no name; the MetaData often does.
      if (meta.ShipName) {
        window.Fleet.applyStatic(mmsi, { Name: meta.ShipName }, when);
      }
      stats.positions++;
    } else if (type === "ShipStaticData") {
      window.Fleet.applyStatic(mmsi, body, when);
      stats.statics++;
    } else {
      stats.other++;
    }
    emit("message", { type, mmsi });
  }

  /* aisstream stamps messages like "2024-05-01 12:34:56.789 +0000 UTC",
     which Date can't parse on its own. */
  function parseTime(s) {
    if (!s) return null;
    const cleaned = String(s).replace(" +0000 UTC", "Z").replace(" ", "T");
    const t = Date.parse(cleaned);
    return isNaN(t) ? null : t;
  }

  return { connect, disconnect, on, getKey, setKey, clearKey, stats, parseTime,
           get isLive() { return !!socket && socket.readyState === WebSocket.OPEN; } };
})();
