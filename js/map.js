/* ------------------------------------------------------------------
   map.js — the chart, the ships on it, and the shaded patch of sea you
   can actually see from the house.
   ------------------------------------------------------------------ */

window.ShipMap = (function () {
  const cfg = window.CONFIG;
  const V = window.Visibility;

  let map = null;
  let markers = new Map();          // mmsi -> L.Marker
  let selected = null;
  let onSelect = () => {};

  function init(elementId, selectHandler) {
    onSelect = selectHandler || onSelect;

    // No Leaflet — offline, or the map files didn't load. The lists are
    // the useful half of this page, so let them carry on without it.
    if (typeof L === "undefined") {
      const box = document.getElementById(elementId);
      if (box) {
        box.classList.add("map-missing");
        box.innerHTML = '<p>The map couldn\'t load, but the ship lists ' +
                        'alongside are still live.</p>';
      }
      return null;
    }

    map = L.map(elementId, {
      center: cfg.map.center,
      zoom: cfg.map.zoom,
      minZoom: cfg.map.minZoom,
      maxZoom: cfg.map.maxZoom,
      zoomControl: true
    });

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19
    }).addTo(map);

    // The sea you can see, shaded.
    L.polygon(V.viewPolygon(), {
      className: "view-cone",
      color: "#f0b429", weight: 1, opacity: 0.7,
      fillColor: "#f0b429", fillOpacity: 0.10,
      interactive: false
    }).addTo(map);

    // The buoyed way up to Southampton.
    L.polyline(window.Fleet.APPROACH.map(w => [w.lat, w.lon]), {
      color: "#5b8def", weight: 2, opacity: 0.5, dashArray: "6 6",
      interactive: false
    }).addTo(map);

    // The house.
    L.marker([cfg.viewpoint.lat, cfg.viewpoint.lon], {
      icon: L.divIcon({
        className: "home-marker",
        html: '<div class="home-dot" title="You are here"></div>',
        iconSize: [16, 16], iconAnchor: [8, 8]
      })
    }).addTo(map).bindPopup(
      `<strong>${cfg.viewpoint.name}</strong><br>` +
      `Eye height ${cfg.viewpoint.eyeHeightM} m — horizon at ` +
      `${window.Geo.horizonNm(cfg.viewpoint.eyeHeightM).toFixed(1)} nm`
    );

    // The Nab Tower and the terminal, as landmarks.
    [[cfg.nab, "nab"], [cfg.port, "port"]].forEach(([p, cls]) => {
      L.circleMarker([p.lat, p.lon], {
        radius: 4, className: "landmark " + cls,
        color: "#6b7280", fillColor: "#6b7280", fillOpacity: 0.8, weight: 1
      }).addTo(map).bindPopup(`<strong>${p.name}</strong>`);
    });

    return map;
  }

  /* An arrow pointing the way the ship is going, sized by importance. */
  function shipIcon(v) {
    const course = v.cogDeg != null ? v.cogDeg : (v.headingDeg != null ? v.headingDeg : 0);
    const current = window.UI.positionIsCurrent(v);
    const cls = [
      "ship-icon",
      v.visibility.visible && current ? "is-visible" : "is-hidden",
      "cat-" + v.class.category,
      "status-" + v.status
    ].join(" ");
    const stale = v.positionAgeSec > cfg.timings.positionAgeWarnMin * 60 ? " is-stale" : "";
    const size = v.class.category === "cruise" ? 28
               : v.class.category === "container" ? 26 : 18;
    return L.divIcon({
      className: cls + stale,
      html: `<svg viewBox="0 0 24 24" width="${size}" height="${size}"
                  style="transform: rotate(${course}deg)">
               <path d="M12 1.5 L19 22 L12 17.5 L5 22 Z"/>
             </svg>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2]
    });
  }

  function popupHtml(v) {
    const vis = v.visibility;
    const rows = [];
    if (v.class.operator) rows.push(["Operator", v.class.operator]);
    rows.push(["What it is", v.class.category === "other"
      ? window.Classify.typeLabel(v.type)
      : `${v.class.label} (${v.class.confidence}) — ${v.class.why}`]);
    if (v.loaM) rows.push(["Size", `${Math.round(v.loaM)} m × ${Math.round(v.beamM || 0)} m`]);
    if (v.destination) rows.push(["Reporting for", v.destination]);
    if (v.sogKn != null) rows.push(["Speed", `${v.sogKn.toFixed(1)} kn`]);
    rows.push(["From the house", `${vis.distNm.toFixed(1)} nm, bearing ${Math.round(vis.bearing)}° (${vis.compass})`]);
    rows.push(["Last report", v.positionAgeSec == null ? "—"
      : window.UI.ago(v.positionAgeSec)]);
    rows.push(["In view", !window.UI.positionIsCurrent(v)
      ? "Can't say — the position is too old to trust"
      : vis.visible ? `Yes — ${vis.reason}` : `No — ${vis.reason}`]);
    if (v.eta) rows.push(["Southampton ETA", window.UI.clock(v.eta.at) + ` (${window.UI.duration(v.eta.hours * 60)})`]);
    if (v.inViewEta) rows.push(["Comes into view", window.UI.clock(v.inViewEta.at) + ` (${window.UI.duration(v.inViewEta.minutes)})`]);

    return `<div class="ship-popup">
      <strong>${escapeHtml(v.name || "Unknown ship")}</strong>
      <span class="mmsi">MMSI ${v.mmsi}</span>
      <table>${rows.map(([k, val]) =>
        `<tr><th>${k}</th><td>${escapeHtml(String(val))}</td></tr>`).join("")}</table>
    </div>`;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  /* Redraw every ship, adding, moving and removing as needed. */
  function render(vessels) {
    if (!map) return;
    const seen = new Set();

    for (const v of vessels) {
      seen.add(v.mmsi);
      let m = markers.get(v.mmsi);
      if (!m) {
        m = L.marker([v.lat, v.lon], { icon: shipIcon(v), riseOnHover: true });
        m.on("click", () => onSelect(v.mmsi));
        m.addTo(map);
        markers.set(v.mmsi, m);
      } else {
        m.setLatLng([v.lat, v.lon]);
        m.setIcon(shipIcon(v));
      }
      m.bindPopup(popupHtml(v));
      if (selected === v.mmsi && !m.isPopupOpen()) m.openPopup();
    }

    for (const [mmsi, m] of markers) {
      if (!seen.has(mmsi)) { map.removeLayer(m); markers.delete(mmsi); }
    }
  }

  /* Centre on one ship and open its details. */
  function focus(mmsi) {
    selected = mmsi;
    if (!map) return;
    const m = markers.get(mmsi);
    if (m) { map.panTo(m.getLatLng()); m.openPopup(); }
  }

  function fitHome() {
    if (map) map.setView([cfg.viewpoint.lat, cfg.viewpoint.lon], 11);
  }

  return { init, render, focus, fitHome, get map() { return map; } };
})();
