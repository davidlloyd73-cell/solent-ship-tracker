/* ------------------------------------------------------------------
   geo.js — the small pile of spherical trigonometry everything else
   leans on. Distances are nautical miles, bearings are degrees true.
   ------------------------------------------------------------------ */

window.Geo = (function () {
  const R_NM = 3440.065;               // mean earth radius, nautical miles
  const rad = d => d * Math.PI / 180;
  const deg = r => r * 180 / Math.PI;

  /* Great-circle distance between two points, in nautical miles. */
  function distanceNm(a, b) {
    const dLat = rad(b.lat - a.lat);
    const dLon = rad(b.lon - a.lon);
    const la1 = rad(a.lat), la2 = rad(b.lat);
    const h = Math.sin(dLat / 2) ** 2 +
              Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2;
    return 2 * R_NM * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  /* Initial bearing from a to b, in degrees true (0-360). */
  function bearing(a, b) {
    const la1 = rad(a.lat), la2 = rad(b.lat), dLon = rad(b.lon - a.lon);
    const y = Math.sin(dLon) * Math.cos(la2);
    const x = Math.cos(la1) * Math.sin(la2) -
              Math.sin(la1) * Math.cos(la2) * Math.cos(dLon);
    return (deg(Math.atan2(y, x)) + 360) % 360;
  }

  /* Where you end up going `distNm` from `a` on bearing `brg`. */
  function destination(a, brg, distNm) {
    const d = distNm / R_NM, t = rad(brg);
    const la1 = rad(a.lat), lo1 = rad(a.lon);
    const la2 = Math.asin(Math.sin(la1) * Math.cos(d) +
                          Math.cos(la1) * Math.sin(d) * Math.cos(t));
    const lo2 = lo1 + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(la1),
                                 Math.cos(d) - Math.sin(la1) * Math.sin(la2));
    return { lat: deg(la2), lon: ((deg(lo2) + 540) % 360) - 180 };
  }

  /* How far away the sea horizon is for an eye `h` metres up, in NM.
     The 2.08 constant folds in the usual allowance for atmospheric
     refraction, which bends light down and buys you ~8% extra range. */
  function horizonNm(heightM) {
    return heightM > 0 ? 2.08 * Math.sqrt(heightM) : 0;
  }

  /* The furthest a thing `objectH` metres tall can be and still show
     above the horizon to an eye `eyeH` metres up. Both horizons add. */
  function maxSightNm(eyeH, objectH) {
    return horizonNm(eyeH) + horizonNm(objectH);
  }

  /* How much of the object is hidden by the earth's curve at `distNm`,
     in metres. Zero means you can see it all the way to the waterline. */
  function hiddenHeightM(eyeH, distNm) {
    const beyond = distNm - horizonNm(eyeH);
    if (beyond <= 0) return 0;
    return (beyond / 2.08) ** 2;
  }

  /* Smallest angle between two bearings, 0-180. */
  function bearingDelta(a, b) {
    const d = Math.abs(((a - b) + 540) % 360 - 180);
    return d;
  }

  /* Compass point for a bearing, for writing it in plain English. */
  function compass(brg) {
    const points = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
                    "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
    return points[Math.round(((brg % 360) / 22.5)) % 16];
  }

  return { distanceNm, bearing, destination, horizonNm, maxSightNm,
           hiddenHeightM, bearingDelta, compass, R_NM };
})();
