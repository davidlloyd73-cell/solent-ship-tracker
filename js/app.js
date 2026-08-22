/* ------------------------------------------------------------------
   app.js — wiring. Starts the map, opens the feed, and keeps the
   lists in step with whatever's out there.
   ------------------------------------------------------------------ */

(function () {
  const cfg = window.CONFIG;

  const el = id => document.getElementById(id);
  let containerOnly = true;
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

    el("container-only").addEventListener("change", e => {
      containerOnly = e.target.checked;
      refresh();
    });

    el("settings-toggle").addEventListener("click", () => {
      const p = el("settings");
      p.hidden = !p.hidden;
      el("settings-toggle").setAttribute("aria-expanded", String(!p.hidden));
    });

    document.querySelectorAll(".ship-list").forEach(list => {
      list.addEventListener("click", e => {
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

  /* --- the loop ----------------------------------------------------- */

  function refresh() {
    window.Fleet.prune();
    let vessels = window.Fleet.snapshot();
    if (containerOnly) vessels = vessels.filter(v => v.class.isContainer);

    window.ShipMap.render(vessels);

    const seen = window.UI.inView(vessels);
    const due = window.UI.dueIn(vessels);
    const out = window.UI.leaving(vessels);

    window.UI.renderList(el("list-inview"), seen, "inView",
      "Nothing in sight — the Solent's empty from here just now.");
    window.UI.renderList(el("list-due"), due, "due",
      "No ships currently reporting for Southampton.");
    window.UI.renderList(el("list-leaving"), out, "leaving",
      "Nothing alongside or on its way out.");

    el("count-inview").textContent = seen.length;
    el("count-due").textContent = due.length;
    el("count-leaving").textContent = out.length;
    el("tracking-count").textContent = window.Fleet.size;
  }
})();
