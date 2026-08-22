/* ------------------------------------------------------------------
   visibility.js — can we actually see it from the house?

   Three things have to be true: it's out to sea rather than behind us,
   it's near enough to clear the horizon, and there's no Isle of Wight
   in the way.
   ------------------------------------------------------------------ */

window.Visibility = (function () {
  const cfg = window.CONFIG;
  const G = window.Geo;
  const home = { lat: cfg.viewpoint.lat, lon: cfg.viewpoint.lon };

  /* Each landmass, turned into the arc of bearings it covers and how
     far off it lies. Built once at load. */
  const landmasses = cfg.visibility.landmasses.map(mass => {
    const points = mass.points
      .map(p => ({ name: p.name, brg: G.bearing(home, p), distNm: G.distanceNm(home, p) }))
      .sort((a, b) => a.brg - b.brg);
    return {
      name: mass.name,
      points,
      from: points[0].brg,
      to: points[points.length - 1].brg
    };
  }).sort((a, b) => a.from - b.from);

  /* Everything we can see at all lies between the first and last bit
     of coast — beyond that you're looking inland over your shoulder. */
  const seaArc = {
    from: landmasses[0].from,
    to: landmasses[landmasses.length - 1].to
  };

  /* How far away land is on a given bearing, in nautical miles.
     Infinity means open water on that line — the Channel between
     Selsey and the Island, or Spithead between the Island and
     Portsmouth. Within a landmass we take the *nearest* coast on that
     bearing, since the near shore is what blocks the view. */
  function landRangeNm(brg) {
    for (const mass of landmasses) {
      if (brg < mass.from || brg > mass.to) continue;

      // The nearest bit of coast anywhere near this line of sight. It's
      // the near shore that blocks the view, so take the minimum rather
      // than averaging — averaging would let you see through headlands.
      let best = Infinity;
      for (const p of mass.points) {
        if (G.bearingDelta(p.brg, brg) <= cfg.visibility.coastWindowDeg) {
          best = Math.min(best, p.distNm);
        }
      }
      if (best < Infinity) return best;

      // No point that close in bearing: interpolate across the gap
      // between the two points either side, inside this landmass.
      let before = null, after = null;
      for (const p of mass.points) {
        if (p.brg <= brg && (!before || p.brg > before.brg)) before = p;
        if (p.brg >= brg && (!after || p.brg < after.brg)) after = p;
      }
      if (before && after) {
        const span = after.brg - before.brg;
        if (span <= 0) return Math.min(before.distNm, after.distNm);
        const t = (brg - before.brg) / span;
        return before.distNm + t * (after.distNm - before.distNm);
      }
    }
    return gapRangeNm(brg);
  }

  /* Bearings that fall between two landmasses. A wide gap is genuinely
     open sea — the Channel between Selsey and the Island runs to France.
     A narrow one is a slot, like the Solent seen between Cowes and Lepe:
     you see some way up it, but not forever, because the far shore
     eventually closes it off. */
  function gapRangeNm(brg) {
    let left = null, right = null;
    for (const mass of landmasses) {
      if (mass.to < brg && (!left || mass.to > left.to)) left = mass;
      if (mass.from > brg && (!right || mass.from < right.from)) right = mass;
    }
    if (!left || !right) return Infinity;             // open sea beyond the coast we know
    const gapDeg = right.from - left.to;
    if (gapDeg > cfg.visibility.openSeaGapDeg) return Infinity;

    // A slot: you can see past the near shores, but not indefinitely.
    const flanking = Math.max(left.points[left.points.length - 1].distNm,
                              right.points[0].distNm);
    return flanking * cfg.visibility.slotOvershoot;
  }

  /* Assumed height of the tallest part of the ship, from its length. */
  function airDraughtM(loaM) {
    if (!loaM) return cfg.visibility.defaultAirDraughtM;
    for (const band of cfg.visibility.airDraughtByLoa) {
      if (loaM <= band.maxLoaM) return band.airDraughtM;
    }
    return cfg.visibility.defaultAirDraughtM;
  }

  /* The whole verdict for one ship, given its position and length. */
  function assess(pos, loaM) {
    if (!pos || pos.lat == null || pos.lon == null) {
      return { visible: false, reason: "no position", distNm: null, bearing: null };
    }
    const distNm = G.distanceNm(home, pos);
    const brg = G.bearing(home, pos);
    const air = airDraughtM(loaM);
    const rangeNm = G.maxSightNm(cfg.viewpoint.eyeHeightM, air);
    const hidden = G.hiddenHeightM(cfg.viewpoint.eyeHeightM, distNm);

    const result = {
      distNm, bearing: brg, compass: G.compass(brg),
      airDraughtM: air, sightRangeNm: rangeNm,
      hiddenHeightM: Math.min(hidden, air),
      visibleFractionPct: air > 0
        ? Math.max(0, Math.min(100, Math.round(100 * (1 - hidden / air))))
        : 0,
      visible: false, reason: ""
    };

    // Land first: being close by is no help if there's a hill in the way.
    if (brg < seaArc.from || brg > seaArc.to) {
      result.reason = "behind you, over the land";
      return result;
    }
    const land = landRangeNm(brg);
    if (distNm > land) {
      const mass = landmasses.find(m => brg >= m.from && brg <= m.to);
      result.reason = `hidden behind ${mass ? mass.name : "land"}`;
      return result;
    }
    // Close enough that the horizon maths, which is deliberately
    // conservative, shouldn't be allowed to rule it out.
    if (distNm <= cfg.visibility.alwaysVisibleWithinNm) {
      result.visible = true;
      result.reason = "close inshore";
      return result;
    }
    if (distNm > rangeNm) {
      result.reason = `over the horizon by ${(distNm - rangeNm).toFixed(1)} nm`;
      return result;
    }
    result.visible = true;
    result.reason = hidden > 1
      ? `hull down — top ${result.visibleFractionPct}% showing`
      : "full height above the horizon";
    return result;
  }

  /* A polygon of the sea you can actually see, for shading on the map.
     Walks the arc a degree at a time, stopping at land or the horizon,
     whichever comes first. */
  function viewPolygon() {
    const pts = [[home.lat, home.lon]];
    const maxRange = G.maxSightNm(cfg.viewpoint.eyeHeightM,
                                  cfg.visibility.airDraughtByLoa.slice(-1)[0].airDraughtM);
    for (let b = seaArc.from; b <= seaArc.to; b += 1) {
      const r = Math.min(maxRange, landRangeNm(b));
      const p = G.destination(home, b, r);
      pts.push([p.lat, p.lon]);
    }
    pts.push([home.lat, home.lon]);
    return pts;
  }

  return { assess, viewPolygon, seaArc, landRangeNm, gapRangeNm, airDraughtM, home, landmasses };
})();
