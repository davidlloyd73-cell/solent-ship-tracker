/* ------------------------------------------------------------------
   ui.js — the three lists down the side, and the little formatting
   helpers that keep the times readable.
   ------------------------------------------------------------------ */

window.UI = (function () {
  const cfg = window.CONFIG;

  /* --- formatting -------------------------------------------------- */

  /* Local clock time, which is what you want when you're deciding
     whether to put the kettle on. */
  function clock(date) {
    if (!date) return "—";
    return date.toLocaleTimeString("en-GB",
      { hour: "2-digit", minute: "2-digit" });
  }

  function dayAndClock(date) {
    if (!date) return "—";
    const today = new Date();
    const sameDay = date.toDateString() === today.toDateString();
    if (sameDay) return clock(date);
    return date.toLocaleDateString("en-GB", { weekday: "short" }) + " " + clock(date);
  }

  function duration(minutes) {
    if (minutes == null) return "—";
    if (minutes < 1) return "now";
    if (minutes < 60) return `${Math.round(minutes)} min`;
    const h = Math.floor(minutes / 60), m = Math.round(minutes % 60);
    return m ? `${h} h ${m} min` : `${h} h`;
  }

  function ago(seconds) {
    if (seconds == null) return "—";
    if (seconds < 60) return `${Math.round(seconds)}s ago`;
    return `${Math.round(seconds / 60)} min ago`;
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  /* --- the lists ---------------------------------------------------- */

  /* Is the position recent enough to make claims about? */
  function positionIsCurrent(v) {
    return v.positionAgeSec == null ||
           v.positionAgeSec <= cfg.timings.assertPositionWithinMin * 60;
  }

  /* Ships you could be looking at right now, nearest first. Only ships whose
     position is current: an old fix says where a ship *was*, and pointing
     someone at a bearing it left half an hour ago is worse than saying
     nothing. Stale ones stay on the other boards, labelled with their age. */
  function inView(vessels) {
    return vessels
      .filter(v => v.visibility.visible && positionIsCurrent(v))
      .sort((a, b) => a.visibility.distNm - b.visibility.distNm);
  }

  /* Inbound for Southampton, soonest first. Ships that have told us
     they're coming, whether or not they're in sight yet. */
  function dueIn(vessels) {
    return vessels
      .filter(v => v.status === "inbound")
      .sort((a, b) => {
        const ea = a.eta ? a.eta.at.getTime() : Infinity;
        const eb = b.eta ? b.eta.at.getTime() : Infinity;
        return ea - eb;
      });
  }

  /* Alongside at Southampton, or on their way back out. */
  function leaving(vessels) {
    return vessels
      .filter(v => v.status === "outbound" || v.status === "alongside")
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === "outbound" ? -1 : 1;
        return (a.distToPortNm || 0) - (b.distToPortNm || 0);
      });
  }

  /* --- rendering ---------------------------------------------------- */

  function confidenceTag(cls) {
    // "unknown" already says so in the category label; no need to say it twice.
    if (cls.category === "other" || cls.category === "unknown" ||
        cls.confidence === "certain") return "";
    return `<span class="tag tag-${cls.confidence}" title="${escapeHtml(cls.why)}">${cls.confidence}</span>`;
  }

  /* A small word saying what sort of ship it is, since the board now
     mixes box boats, liners and ferries. */
  function categoryTag(cls) {
    if (cls.category === "other") return "";
    return `<span class="cat cat-${cls.category}">${escapeHtml(cls.label)}</span>`;
  }

  function shipRow(v, mode) {
    const vis = v.visibility;
    const name = escapeHtml(v.name || `MMSI ${v.mmsi}`);
    const operator = v.class.operator ? escapeHtml(v.class.operator) : "";

    let line2 = "", line3 = "";

    if (mode === "inView") {
      line2 = `<span class="big">${Math.round(vis.bearing)}° ${vis.compass}</span>
               <span class="sep">·</span> ${vis.distNm.toFixed(1)} nm out`;
      line3 = escapeHtml(vis.reason);
    } else if (mode === "due") {
      const when = v.eta ? dayAndClock(v.eta.at) : "—";
      const inMin = v.eta ? duration(v.eta.hours * 60) : "";
      line2 = `<span class="big">${when}</span>
               ${inMin ? `<span class="sep">·</span> in ${inMin}` : ""}`;
      line3 = vis.visible
        ? `In view now — ${Math.round(vis.bearing)}° ${vis.compass}, ${vis.distNm.toFixed(1)} nm`
        : (v.inViewEta
            ? `In view about ${clock(v.inViewEta.at)}`
            : escapeHtml(vis.reason));
    } else {
      const dest = v.destination ? escapeHtml(v.destination) : "destination not given";
      line2 = v.status === "alongside"
        ? `<span class="big">Alongside</span> <span class="sep">·</span> next: ${dest}`
        : `<span class="big">Outbound</span> <span class="sep">·</span> for ${dest}`;
      line3 = vis.visible
        ? `In view — ${Math.round(vis.bearing)}° ${vis.compass}, ${vis.distNm.toFixed(1)} nm`
        : escapeHtml(vis.reason);
    }

    const stale = v.positionAgeSec > cfg.timings.positionAgeWarnMin * 60
      ? `<span class="stale" title="Last position report">${ago(v.positionAgeSec)}</span>` : "";
    // Once we can't vouch for the position, say so instead of quoting a
    // bearing as though it were current.
    if (!positionIsCurrent(v)) {
      line3 = `Last heard ${ago(v.positionAgeSec)} — position no longer reliable`;
    }

    return `<li class="ship ${vis.visible && positionIsCurrent(v) ? "visible" : ""} cat-${v.class.category}"
                data-mmsi="${v.mmsi}" tabindex="0">
      <div class="ship-head">
        <span class="ship-name">${name}</span>
        ${confidenceTag(v.class)}
        ${stale}
      </div>
      <div class="ship-op">${categoryTag(v.class)}${operator ? " · " + operator : ""}</div>
      <div class="ship-line">${line2}</div>
      <div class="ship-note">${line3}</div>
    </li>`;
  }

  /* `empty` is trusted markup built by app.js, so an empty list can offer
     a way out of the filter that emptied it. */
  function renderList(el, vessels, mode, empty) {
    if (!vessels.length) {
      el.innerHTML = `<li class="empty">${empty}</li>`;
      return;
    }
    el.innerHTML = vessels.map(v => shipRow(v, mode)).join("");
  }

  return { clock, dayAndClock, duration, ago, escapeHtml, positionIsCurrent,
           inView, dueIn, leaving, renderList, shipRow, categoryTag };
})();
