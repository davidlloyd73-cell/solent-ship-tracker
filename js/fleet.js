/* ------------------------------------------------------------------
   fleet.js — everything we currently believe about every ship.

   AIS arrives as two separate dribbles: positions every few seconds,
   and the ship's name, size and destination every few minutes. This
   keeps one record per ship and merges the two together.
   ------------------------------------------------------------------ */

window.Fleet = (function () {
  const cfg = window.CONFIG;
  const G = window.Geo;

  /* The way in. Big ships don't cut the corner — they come up from the
     Nab, along the eastern Solent, past Calshot and up Southampton
     Water. Measuring along this chain gives a far better ETA than a
     straight line, which would run them over the Isle of Wight. */
  const APPROACH = [
    { name: "Nab Tower",        lat: 50.6667, lon: -0.9500 },
    { name: "Horse Sand",       lat: 50.7450, lon: -1.0500 },
    { name: "Spithead",         lat: 50.7800, lon: -1.1600 },
    { name: "Calshot",          lat: 50.8180, lon: -1.3080 },
    { name: "Southampton",      lat: cfg.port.lat, lon: cfg.port.lon }
  ];

  const vessels = new Map();          // MMSI -> record

  function blank(mmsi) {
    return {
      mmsi,
      name: null, callSign: null, imo: null, type: null,
      loaM: null, beamM: null, draughtM: null,
      destination: null, reportedEta: null,
      lat: null, lon: null, sogKn: null, cogDeg: null, headingDeg: null,
      navStatus: null,
      positionAt: null, staticAt: null, lastSeen: null,
      prevDistToPortNm: null, distToPortNm: null, closing: null,
      firstSeen: Date.now()
    };
  }

  function get(mmsi) {
    if (!vessels.has(mmsi)) vessels.set(mmsi, blank(mmsi));
    return vessels.get(mmsi);
  }

  /* --- taking data in ------------------------------------------- */

  function applyPosition(mmsi, p, when) {
    const v = get(mmsi);
    v.lat = p.Latitude;
    v.lon = p.Longitude;
    v.sogKn = p.Sog != null && p.Sog < 102.3 ? p.Sog : null;
    v.cogDeg = p.Cog != null && p.Cog < 360 ? p.Cog : null;
    v.headingDeg = p.TrueHeading != null && p.TrueHeading < 360 ? p.TrueHeading : null;
    if (p.NavigationalStatus != null) v.navStatus = p.NavigationalStatus;
    v.positionAt = when;
    v.lastSeen = when;

    const d = G.distanceNm({ lat: v.lat, lon: v.lon },
                           { lat: cfg.port.lat, lon: cfg.port.lon });
    if (v.distToPortNm != null && Math.abs(v.distToPortNm - d) > 0.05) {
      v.prevDistToPortNm = v.distToPortNm;
      v.closing = d < v.distToPortNm;
    }
    v.distToPortNm = d;
    return v;
  }

  function applyStatic(mmsi, s, when) {
    const v = get(mmsi);
    if (s.Name) v.name = s.Name.replace(/@/g, "").trim() || null;
    if (s.CallSign) v.callSign = s.CallSign.replace(/@/g, "").trim() || null;
    if (s.ImoNumber) v.imo = s.ImoNumber;
    if (s.Type != null) v.type = s.Type;
    if (s.MaximumStaticDraught) v.draughtM = s.MaximumStaticDraught;
    if (s.Dimension) {
      const { A, B, C, D } = s.Dimension;
      if (A != null && B != null) v.loaM = A + B;
      if (C != null && D != null) v.beamM = C + D;
    }
    if (s.Destination) v.destination = s.Destination.replace(/@/g, "").trim() || null;
    if (s.Eta) v.reportedEta = etaToDate(s.Eta);
    v.staticAt = when;
    v.lastSeen = when;
    return v;
  }

  /* AIS ETA carries no year — just month, day, hour, minute, in UTC.
     Assume the nearest sensible year and reject the "not available"
     sentinel values ships send when they haven't bothered. */
  function etaToDate(eta) {
    const { Month, Day, Hour, Minute } = eta || {};
    if (!Month || !Day || Hour == null || Hour > 23 || Minute == null || Minute > 59) {
      return null;
    }
    const now = new Date();
    let year = now.getUTCFullYear();
    let d = new Date(Date.UTC(year, Month - 1, Day, Hour, Minute));
    // If that lands more than a couple of months in the past, it's
    // meant to be next year — and vice versa across New Year.
    const monthsOff = (d - now) / (1000 * 60 * 60 * 24 * 30);
    if (monthsOff < -2) d = new Date(Date.UTC(year + 1, Month - 1, Day, Hour, Minute));
    else if (monthsOff > 10) d = new Date(Date.UTC(year - 1, Month - 1, Day, Hour, Minute));
    return d;
  }

  /* --- working things out --------------------------------------- */

  /* Distance still to run to Southampton, following the buoyed
     approach rather than cutting across the Island. */
  function routeDistanceNm(pos) {
    // Find the waypoint the ship has most nearly reached, then add up
    // what's left of the chain from there.
    let bestIdx = 0, bestScore = Infinity;
    for (let i = 0; i < APPROACH.length; i++) {
      const toWp = G.distanceNm(pos, APPROACH[i]);
      let remaining = 0;
      for (let j = i; j < APPROACH.length - 1; j++) {
        remaining += G.distanceNm(APPROACH[j], APPROACH[j + 1]);
      }
      const total = toWp + remaining;
      if (total < bestScore) { bestScore = total; bestIdx = i; }
    }
    return { distNm: bestScore, nextWaypoint: APPROACH[bestIdx].name };
  }

  /* Is it heading up-harbour or back out? Falls back to the course it's
     steering when we've not yet seen it move far enough to tell. */
  function isClosingOnPort(v) {
    if (v.closing != null) return v.closing;
    const course = v.cogDeg != null ? v.cogDeg : v.headingDeg;
    if (course == null || v.lat == null) return null;
    const toPort = G.bearing({ lat: v.lat, lon: v.lon },
                             { lat: cfg.port.lat, lon: cfg.port.lon });
    return G.bearingDelta(course, toPort) < 90;
  }

  /* Where is it in its life story? */
  function statusOf(v) {
    const alongside = v.distToPortNm != null &&
                      v.distToPortNm <= cfg.port.berthRadiusNm &&
                      (v.sogKn == null || v.sogKn < 1);
    if (alongside) return "alongside";

    const bound = window.Classify.boundForSouthampton(v.destination);
    const moving = v.sogKn != null && v.sogKn >= 1;
    const closing = isClosingOnPort(v);

    if (moving && bound && closing !== false) return "inbound";
    if (moving && !bound && closing === false &&
        v.distToPortNm != null && v.distToPortNm < 40) return "outbound";
    if (moving && bound) return "inbound";
    return "passing";
  }

  /* Our own ETA, from where it is and how fast it's going. More use
     than the one typed in on the bridge, which is often days stale. */
  function computedEta(v) {
    if (v.lat == null || v.sogKn == null || v.sogKn < 1) return null;
    const route = routeDistanceNm({ lat: v.lat, lon: v.lon });
    const hours = route.distNm / v.sogKn;
    if (!isFinite(hours) || hours > 48) return null;
    return {
      at: new Date(Date.now() + hours * 3600 * 1000),
      distNm: route.distNm,
      hours
    };
  }

  /* When will it pass the point where it comes into view? Rough, but
     it's the number you actually want: "look out of the window at…". */
  function inViewEta(v, vis) {
    if (v.lat == null || v.sogKn == null || v.sogKn < 1) return null;
    if (vis.visible) return null;
    // Step the ship forward along its course and see when the
    // visibility test starts passing. Half-minute steps, 6 hours max.
    const stepMin = 0.5;
    let pos = { lat: v.lat, lon: v.lon };
    const course = v.cogDeg != null ? v.cogDeg : v.headingDeg;
    if (course == null) return null;
    for (let t = stepMin; t <= 360; t += stepMin) {
      pos = G.destination(pos, course, v.sogKn * (stepMin / 60));
      if (window.Visibility.assess(pos, v.loaM).visible) {
        return { at: new Date(Date.now() + t * 60000), minutes: t };
      }
    }
    return null;
  }

  /* The full picture for one ship, recomputed on demand. */
  function enrich(v) {
    const cls = window.Classify.classify(v);
    const vis = window.Visibility.assess(
      v.lat == null ? null : { lat: v.lat, lon: v.lon }, v.loaM);
    const status = statusOf(v);
    const eta = computedEta(v);
    return {
      ...v,
      class: cls,
      visibility: vis,
      status,
      eta,
      inViewEta: inViewEta(v, vis),
      positionAgeSec: v.positionAt ? (Date.now() - v.positionAt) / 1000 : null,
      boundForSouthampton: window.Classify.boundForSouthampton(v.destination)
    };
  }

  /* Forget ships we haven't heard from in a while — out of range, or
     switched off alongside. */
  function prune() {
    const cutoff = Date.now() - cfg.timings.staleAfterMin * 60000;
    let dropped = 0;
    for (const [mmsi, v] of vessels) {
      if ((v.lastSeen || 0) < cutoff) { vessels.delete(mmsi); dropped++; }
    }
    return dropped;
  }

  /* Everything, enriched, newest information first. */
  function snapshot() {
    return Array.from(vessels.values())
      .filter(v => v.lat != null)
      .map(enrich);
  }

  function clear() { vessels.clear(); }

  return { applyPosition, applyStatic, snapshot, prune, clear, enrich, isClosingOnPort,
           routeDistanceNm, etaToDate, APPROACH,
           get size() { return vessels.size; } };
})();
