/* ------------------------------------------------------------------
   app.js — wiring. Starts the map, opens the feed, and keeps the
   lists in step with whatever's out there.
   ------------------------------------------------------------------ */

(function () {
  const cfg = window.CONFIG;

  const el = id => document.getElementById(id);
  // Which categories are on the board. Ferries and everything else are
  // off by default — they'd bury the ships you're actually waiting for.
  // Ferries and known "other" traffic are off by default — they'd bury the
  // ships you're waiting for. Unidentified ships stay ON: one of them may be
  // the liner you can see out of the window.
  const show = { container: true, cruise: true, ferry: false,
                 unknown: true, other: false };
  const CATS = ["container", "cruise", "ferry", "unknown", "other"];
  let refreshTimer = null;

  document.addEventListener("DOMContentLoaded", () => {
    try {
      window.ShipMap.init("map", mmsi => highlightRow(mmsi));
    } catch (e) {
      console.error("Map failed to start:", e);
    }

    el("viewpoint-name").textContent = cfg.viewpoint.name;
    el("eye-height").value = cfg.viewpoint.eyeHeightM;
    el("horizon-note").textContent =
      `${window.Geo.horizonNm(cfg.viewpoint.eyeHeightM).toFixed(1)} nm`;

    el("api-key").value = window.Ais.getKey();
    wireControls();

    window.Ais.on("status", onStatus);

    if (window.Ais.getKey()) {
      window.Ais.connect();
    } else {
      startDemo();
    }

    refreshTimer = setInterval(refresh, cfg.timings.uiRefreshMs);
    refresh();
  });

  /* --- controls ----------------------------------------------------- */

  function wireControls() {
    el("save-key").addEventListener("click", () => {
      const key = el("api-key").value.trim();
      if (!key) { setStatus("no-key", "Paste a key first."); return; }
      window.Demo.stop();
      window.Fleet.clear();
      window.Ais.setKey(key);
      el("demo-banner").hidden = true;
      window.Ais.connect();
      refresh();
    });

    el("use-demo").addEventListener("click", () => {
      window.Ais.disconnect();
      window.Fleet.clear();
      startDemo();
      refresh();
    });

    el("eye-height").addEventListener("change", e => {
      const h = parseFloat(e.target.value);
      if (!isFinite(h) || h <= 0) return;
      cfg.viewpoint.eyeHeightM = h;
      el("horizon-note").textContent = `${window.Geo.horizonNm(h).toFixed(1)} nm`;
      refresh();
    });

    CATS.forEach(cat => {
      el("show-" + cat).addEventListener("change", e => {
        show[cat] = e.target.checked;
        refresh();
      });
    });

    el("run-test").addEventListener("click", runConnectionTest);
    el("run-test-top").addEventListener("click", () => {
      el("settings").hidden = false;
      el("settings-toggle").setAttribute("aria-expanded", "true");
      runConnectionTest();
      el("test-output").scrollIntoView({ block: "center", behavior: "smooth" });
    });

    el("settings-toggle").addEventListener("click", () => {
      const p = el("settings");
      p.hidden = !p.hidden;
      el("settings-toggle").setAttribute("aria-expanded", String(!p.hidden));
    });

    document.querySelectorAll(".ship-list").forEach(list => {
      list.addEventListener("click", e => {
        if (e.target.dataset.action === "show-all") {
          CATS.forEach(cat => { show[cat] = true; el("show-" + cat).checked = true; });
          refresh();
          return;
        }
        const li = e.target.closest(".ship");
        if (li) window.ShipMap.focus(Number(li.dataset.mmsi));
      });
      list.addEventListener("keydown", e => {
        if (e.key !== "Enter" && e.key !== " ") return;
        const li = e.target.closest(".ship");
        if (li) { e.preventDefault(); window.ShipMap.focus(Number(li.dataset.mmsi)); }
      });
    });
  }

  function startDemo() {
    el("demo-banner").hidden = false;
    window.Demo.start();
    setStatus("demo", "Showing invented ships — add a key for the real thing.");
  }

  /* --- status ------------------------------------------------------- */

  function onStatus({ state, detail }) { setStatus(state, detail); }

  function setStatus(state, detail) {
    const dot = el("status-dot");
    const text = el("status-text");
    dot.className = "status-dot state-" + state;
    text.textContent = detail || state;
  }

  function highlightRow(mmsi) {
    document.querySelectorAll(".ship.selected").forEach(n => n.classList.remove("selected"));
    const row = document.querySelector(`.ship[data-mmsi="${mmsi}"]`);
    if (row) {
      row.classList.add("selected");
      row.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }

  function runConnectionTest() {
    const out = el("test-output");
    out.hidden = false;
    out.textContent = "";
    const stamp = () => new Date().toLocaleTimeString("en-GB");
    window.Ais.diagnose(line => {
      out.textContent += `[${stamp()}] ${line}\n\n`;
      out.scrollTop = out.scrollHeight;
    });
  }

  /* A dead feed must not be able to hide inside a collapsed panel. */
  function updateDeadBanner() {
    const live = window.Demo.running || !window.Ais.getKey() ||
                 window.Ais.stats.positions > 0;
    el("dead-banner").hidden = live;
  }

  /* Everything needed to answer "I can see a ship, why isn't it listed?" —
     deliberately ignoring the category filters. */
  function updateDiagnostics(all, counts) {
    const box = el("diagnostics");
    const st = window.Ais.stats;
    const lines = [];

    if (window.Demo.running) {
      lines.push(row("Feed", "demonstration ships — no live data"));
    } else if (!window.Ais.getKey()) {
      lines.push(row("Feed", "no API key set"));
    } else {
      const msgs = st.positions + st.statics;
      lines.push(row("Reports received", msgs ? msgs.toLocaleString() : "none yet"));
      lines.push(row("Last report", st.lastMessageAt
        ? window.UI.ago((Date.now() - st.lastMessageAt) / 1000) : "—"));
      if (st.lastError) {
        lines.push(row("aisstream said", window.UI.escapeHtml(st.lastError)));
      }
      if (st.lastCloseCode && !st.lastMessageAt) {
        lines.push(row("Last close code", st.lastCloseCode +
          (st.lastCloseReason ? ` — ${window.UI.escapeHtml(st.lastCloseReason)}` : "")));
      }
      if (st.reconnects) {
        lines.push(row("Reconnects", `${st.reconnects} — if this keeps climbing, ` +
          `the same key may be open in another tab or on another device`));
      }
    }

    const SHORT = { container: "container", cruise: "cruise", ferry: "ferry",
                    unknown: "not yet identified", other: "other" };
    lines.push(row("Tracking", `${all.length} vessels`));
    lines.push(row("Of which",
      CATS.filter(c => counts[c]).map(c => `${counts[c]} ${SHORT[c]}`).join(", ") || "—"));

    const nearest = all
      .filter(v => v.visibility.distNm != null)
      .sort((a, b) => a.visibility.distNm - b.visibility.distNm)
      .slice(0, 6);

    if (nearest.length) {
      lines.push('<div class="diag-head">Nearest vessels, whatever they are</div>');
      lines.push('<ul class="diag-list">' + nearest.map(v => {
        const vis = v.visibility;
        return `<li><span class="cat cat-${v.class.category}">${
          window.UI.escapeHtml(v.name || "MMSI " + v.mmsi)}</span> — ` +
          `${window.UI.escapeHtml(v.class.label)}, ` +
          `${vis.distNm.toFixed(1)} nm at ${Math.round(vis.bearing)}° ${vis.compass}` +
          `${vis.visible && window.UI.positionIsCurrent(v) ? ", in view" : ""}` +
          `${v.positionAgeSec > 60 ? ` — last heard ${window.UI.ago(v.positionAgeSec)}` : ""}</li>`;
      }).join("") + "</ul>");
    }

    box.innerHTML = lines.join("");
  }

  function row(label, value) {
    return `<div class="diag-row"><span>${window.UI.escapeHtml(label)}</span>` +
           `<strong>${value}</strong></div>`;
  }

  /* --- the loop ----------------------------------------------------- */

  function refresh() {
    window.Fleet.prune();
    const all = window.Fleet.snapshot();
    const counts = { container: 0, cruise: 0, ferry: 0, unknown: 0, other: 0 };
    all.forEach(v => { counts[v.class.category]++; });
    const vessels = all.filter(v => show[v.class.category]);

    window.ShipMap.render(vessels);

    const seen = window.UI.inView(vessels);
    const due = window.UI.dueIn(vessels);
    const out = window.UI.leaving(vessels);

    const empty = emptyStateFactory(all.length, vessels.length);

    window.UI.renderList(el("list-inview"), seen, "inView",
      empty("Nothing in sight from here just now."));
    window.UI.renderList(el("list-due"), due, "due",
      empty("Nothing currently reporting for Southampton."));
    window.UI.renderList(el("list-leaving"), out, "leaving",
      empty("Nothing alongside or on its way out."));

    el("count-inview").textContent = seen.length;
    el("count-due").textContent = due.length;
    el("count-leaving").textContent = out.length;
    el("tracking-count").textContent = all.length;
    updateFeedInfo(all.length, counts);
    updateDiagnostics(all, counts);
    updateDeadBanner();
  }

  /* An empty list is ambiguous: is the feed dead, or is the Solent just
     quiet, or has the container filter hidden everything? Say which. */
  function emptyStateFactory(total, shownCount) {
    const receiving = window.Demo.running || window.Ais.stats.positions > 0;
    const hidden = total - shownCount;
    return function (quietText) {
      if (!receiving) {
        return "Waiting for the first AIS report. If this doesn't clear " +
               "within a minute or two, check the API key in Settings.";
      }
      if (shownCount === 0 && hidden > 0) {
        return `Nothing of the sort you've asked for is in range right now. ` +
               `${hidden} other vessel${hidden === 1 ? " is" : "s are"} being tracked — ` +
               `<button type="button" class="link" data-action="show-all">show everything</button>.`;
      }
      return window.UI.escapeHtml(quietText);
    };
  }

  /* The readout beside the status light, so a quiet page can be told
     apart from a broken one at a glance. */
  function updateFeedInfo(total, counts) {
    const info = el("feed-info");
    if (window.Demo.running || !window.Ais.getKey()) { info.textContent = ""; return; }
    const msgs = window.Ais.stats.positions + window.Ais.stats.statics;
    if (!msgs) { info.textContent = ""; return; }
    info.textContent = `${total} vessel${total === 1 ? "" : "s"} · ` +
                       `${counts.container} container · ${counts.cruise} cruise · ` +
                       `${msgs.toLocaleString()} reports`;
  }
})();
