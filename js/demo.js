/* ------------------------------------------------------------------
   demo.js — invented ships, so the page does something before you've
   signed up for a key. Everything here is made up. The banner across
   the top says so, loudly, because a plausible-looking ship that isn't
   really there would be worse than no ship at all.
   ------------------------------------------------------------------ */

window.Demo = (function () {
  const cfg = window.CONFIG;
  const G = window.Geo;

  let timer = null;
  let running = false;

  // Positions are given as "how far back down the approach route",
  // so they walk up the real shipping lane rather than over the Island.
  const SHIPS = [
    { mmsi: 999000001, name: "MSC ISABELLA",   type: 70, loa: 400, beam: 61,
      dest: "GBSOU", sog: 17.5, offsetNm: 34, draught: 15.2 },
    { mmsi: 999000002, name: "ONE HARBOUR",    type: 71, loa: 364, beam: 51,
      dest: "SOUTHAMPTON", sog: 15.0, offsetNm: 18, draught: 14.1 },
    { mmsi: 999000003, name: "BERLIN EXPRESS", type: 70, loa: 400, beam: 61,
      dest: "GBSOU", sog: 12.5, offsetNm: 7, draught: 14.8 },
    { mmsi: 999000004, name: "CMA CGM THAMES", type: 70, loa: 300, beam: 48,
      dest: "DEHAM", sog: 0.1, offsetNm: -0.2, draught: 12.0, alongside: true },
    { mmsi: 999000005, name: "GRANDE PORTO",   type: 70, loa: 214, beam: 32,
      dest: "BEANR", sog: 14.0, offsetNm: -12, draught: 9.4, outbound: true },
    { mmsi: 999000006, name: "QUEEN VICTORIA", type: 60, loa: 294, beam: 32,
      dest: "GBSOU", sog: 18.0, offsetNm: 26, draught: 8.0 },
    { mmsi: 999000007, name: "IONA",           type: 60, loa: 344, beam: 42,
      dest: "ESVGO", sog: 16.0, offsetNm: -20, draught: 8.6, outbound: true },
    { mmsi: 999000008, name: "ST FAITH",       type: 60, loa: 77,  beam: 17,
      dest: "RYDE", sog: 11.0, offsetNm: 11, draught: 2.5 }
  ];

  /* Walk back down the approach chain from Southampton by `nm`, to get
     a position on the real route. Negative means already up-harbour. */
  function positionAtOffset(nm) {
    const route = window.Fleet.APPROACH.slice().reverse();   // port first
    if (nm <= 0) return { pos: route[0], course: 300 };
    let remaining = nm;
    for (let i = 0; i < route.length - 1; i++) {
      const legNm = G.distanceNm(route[i], route[i + 1]);
      if (remaining <= legNm) {
        const brg = G.bearing(route[i], route[i + 1]);
        const p = G.destination(route[i], brg, remaining);
        return { pos: p, course: (brg + 180) % 360 };
      }
      remaining -= legNm;
    }
    // Beyond the Nab: carry on out into the Channel to the south-east.
    const last = route[route.length - 1];
    const p = G.destination(last, 140, remaining);
    return { pos: p, course: 320 };
  }

  function tick(elapsedHours) {
    const now = Date.now();
    for (const s of SHIPS) {
      const travelled = s.alongside ? 0 : s.sog * elapsedHours;
      const offset = s.outbound ? s.offsetNm - travelled : s.offsetNm - travelled;
      const { pos, course } = positionAtOffset(s.outbound ? -offset : offset);

      window.Fleet.applyStatic(s.mmsi, {
        Name: s.name, Type: s.type, Destination: s.dest,
        Dimension: { A: Math.round(s.loa * 0.8), B: Math.round(s.loa * 0.2),
                     C: Math.round(s.beam / 2), D: Math.round(s.beam / 2) },
        MaximumStaticDraught: s.draught,
        Eta: etaFields(now + (offset / Math.max(s.sog, 1)) * 3600000)
      }, now);

      window.Fleet.applyPosition(s.mmsi, {
        Latitude: pos.lat, Longitude: pos.lon,
        Sog: s.sog, Cog: s.outbound ? (course + 180) % 360 : course,
        TrueHeading: s.outbound ? (course + 180) % 360 : course,
        NavigationalStatus: s.alongside ? 5 : 0
      }, now);
    }
  }

  function etaFields(ms) {
    const d = new Date(ms);
    return { Month: d.getUTCMonth() + 1, Day: d.getUTCDate(),
             Hour: d.getUTCHours(), Minute: d.getUTCMinutes() };
  }

  function start() {
    if (running) return;
    running = true;
    const startedAt = Date.now();
    tick(0);
    // Run the clock at 20x, so ships visibly move while you watch.
    timer = setInterval(() => {
      tick(((Date.now() - startedAt) / 3600000) * 20);
    }, 2000);
  }

  function stop() {
    running = false;
    clearInterval(timer);
    timer = null;
    SHIPS.forEach(() => {});
  }

  return { start, stop, get running() { return running; }, SHIPS };
})();
