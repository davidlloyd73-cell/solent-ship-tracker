/* ------------------------------------------------------------------
   config.js — everything you might want to tweak lives here.
   Nothing secret goes in this file. Your AIS key is typed into the
   page and kept in your browser only (see README).
   ------------------------------------------------------------------ */

window.CONFIG = {

  /* --- Where you're watching from -------------------------------- */
  // Marine Drive, West Wittering. Nudge these if the view lines look
  // slightly off — a hundred metres makes a visible difference.
  viewpoint: {
    name: "Marine Drive, West Wittering",
    lat: 50.7720,
    lon: -0.9010,
    // Height of your eye above sea level, in metres. Standing on the
    // beach is ~2 m; a first-floor window on the seafront is ~8-10 m.
    // This sets how far over the horizon you can see, so it matters.
    eyeHeightM: 9
  },

  /* --- The patch of sea we listen to ----------------------------- */
  // Southampton Water, the Solent, the Nab approaches and a chunk of
  // open Channel, so we pick ships up well before they're in view.
  // Format is [[lat, lon] south-west, [lat, lon] north-east].
  boundingBox: [[50.20, -1.95], [50.98, -0.20]],

  /* --- Map ------------------------------------------------------- */
  map: {
    center: [50.72, -1.05],
    zoom: 10,
    minZoom: 8,
    maxZoom: 14
  },

  /* --- Southampton ----------------------------------------------- */
  // DP World Southampton container terminal, at the head of the Water.
  // Arrival ETAs we work out ourselves are ETAs to this point.
  port: {
    name: "DP World Southampton",
    lat: 50.9020,
    lon: -1.4180,
    // A ship within this many nautical miles, doing under 1 knot, is
    // treated as alongside rather than under way.
    berthRadiusNm: 1.2
  },

  // The Nab Tower — the gateway ships pass on their way in and out.
  // Useful as a "they're about to be in view" marker.
  nab: { name: "Nab Tower", lat: 50.6667, lon: -0.9500 },

  /* --- What counts as "in view" ---------------------------------- */
  visibility: {
    // Ships closer than this are drawn as in view even if the horizon
    // maths is marginal — atmospheric refraction is generous on a
    // clear day and the maths is deliberately conservative.
    alwaysVisibleWithinNm: 4,

    // Assumed height of the tallest bit of a ship above the water, by
    // length. A 400 m container ship stacked high is 60 m+; a small
    // coaster is 25 m. Used for the over-the-horizon calculation.
    airDraughtByLoa: [
      { maxLoaM: 100, airDraughtM: 22 },
      { maxLoaM: 200, airDraughtM: 35 },
      { maxLoaM: 300, airDraughtM: 48 },
      { maxLoaM: 999, airDraughtM: 60 }
    ],
    defaultAirDraughtM: 40,

    // A gap between two landmasses wider than this is treated as open
    // sea. Anything narrower is a slot with a far shore — the Solent
    // seen between Cowes and Lepe, rather than the open Channel.
    openSeaGapDeg: 15,
    // How wide a fan of coastline counts as "on this line of sight".
    coastWindowDeg: 8,
    // How far past the near shores you can see up such a slot.
    slotOvershoot: 1.4,

    // The land that gets in the way, grouped into separate masses.
    // Each landmass is a run of coastline; the code works out which
    // bearings it covers and how far off it lies. The gaps *between*
    // landmasses are open water — the Channel between Selsey and the
    // Island, and Spithead between the Island and Portsmouth — so a
    // ship out there is seen, not blocked.
    landmasses: [
      {
        name: "Selsey peninsula",
        points: [
          { name: "Selsey W shore",     lat: 50.7300, lon: -0.8130 },
          { name: "Selsey Bill",        lat: 50.7240, lon: -0.7890 }
        ]
      },
      {
        name: "Isle of Wight",
        points: [
          { name: "St Catherine's Pt",  lat: 50.5750, lon: -1.2980 },
          { name: "Ventnor",            lat: 50.5950, lon: -1.2100 },
          { name: "Dunnose Point",      lat: 50.6000, lon: -1.1500 },
          { name: "Shanklin",           lat: 50.6300, lon: -1.1800 },
          { name: "Sandown",            lat: 50.6550, lon: -1.1500 },
          { name: "Culver Cliff",       lat: 50.6650, lon: -1.0900 },
          { name: "Bembridge Foreland", lat: 50.6847, lon: -1.0667 },
          { name: "St Helens",          lat: 50.7000, lon: -1.0800 },
          { name: "Ryde",               lat: 50.7300, lon: -1.1600 },
          { name: "Wootton",            lat: 50.7300, lon: -1.2200 },
          { name: "Cowes",              lat: 50.7660, lon: -1.2980 },
          { name: "Gurnard",            lat: 50.7620, lon: -1.3500 }
        ]
      },
      {
        // The mainland shore you see across Spithead and up the Solent,
        // from the Beaulieu shore round to the Chichester Harbour mouth.
        name: "Solent north shore",
        points: [
          { name: "Lepe",               lat: 50.7870, lon: -1.3500 },
          { name: "Calshot",            lat: 50.8180, lon: -1.3080 },
          { name: "Lee-on-Solent",      lat: 50.8000, lon: -1.2000 },
          { name: "Gosport",            lat: 50.7900, lon: -1.1300 },
          { name: "Southsea",           lat: 50.7800, lon: -1.0900 },
          { name: "Eastney",            lat: 50.7860, lon: -1.0330 },
          { name: "Hayling, Eastoke",   lat: 50.7833, lon: -0.9500 }
        ]
      }
    ]
  },

  /* --- Which ships we care about --------------------------------- */
  fleet: {
    // AIS ship types 70-79 are "cargo". That covers container ships,
    // bulkers and car carriers alike — AIS can't tell them apart — so
    // we lean on operator names and sheer size as well.
    cargoTypeRange: [70, 79],

    // A cargo ship this long calling at Southampton is, in practice,
    // a container ship or a car carrier.
    bigShipLoaM: 200,

    // Name prefixes that give the operator away. Matched case-
    // insensitively against the start of the AIS ship name.
    containerOperators: [
      { match: "MSC ",      operator: "MSC" },
      { match: "MAERSK",    operator: "Maersk" },
      { match: "CMA CGM",   operator: "CMA CGM" },
      { match: "ONE ",      operator: "Ocean Network Express" },
      { match: "OOCL",      operator: "OOCL" },
      { match: "EVER ",     operator: "Evergreen" },
      { match: "COSCO",     operator: "COSCO" },
      { match: "HMM ",      operator: "HMM" },
      { match: "ZIM ",      operator: "ZIM" },
      { match: "APL ",      operator: "APL" },
      { match: "YM ",       operator: "Yang Ming" },
      { match: "HYUNDAI",   operator: "HMM" },
      { match: "NYK ",      operator: "NYK" },
      { match: "CSCL",      operator: "CSCL" },
      { match: "AL ",       operator: "Hapag-Lloyd" },
      { match: "SEASPAN",   operator: "Seaspan" },
      { match: "SEAMAX",    operator: "Seamax" },
      { match: "X-PRESS",   operator: "X-Press Feeders" },
      { match: "CONTSHIP",  operator: "Contship" },
      { match: "VEGA ",     operator: "Vega" }
    ],

    // Ship names ending in these usually belong to Hapag-Lloyd's
    // "…EXPRESS" series and similar container naming conventions.
    containerNameSuffixes: [" EXPRESS", " TRADER", " BRIDGE"],

    // Destination strings that mean Southampton. AIS destinations are
    // typed in by hand on the bridge, so they're gloriously untidy.
    southamptonAliases: ["SOUTHAMPTON", "SOTON", "GBSOU", "SOU", "GB SOU", "UKSOU"]
  },

  /* --- Housekeeping ---------------------------------------------- */
  timings: {
    // Drop a ship from the board if we've heard nothing for this long.
    staleAfterMin: 45,
    // Fade its marker once its position is older than this.
    positionAgeWarnMin: 6,
    // Redraw the lists this often (positions redraw as they arrive).
    uiRefreshMs: 5000,
    // WebSocket reconnect backoff, in milliseconds.
    reconnectMinMs: 2000,
    reconnectMaxMs: 60000
  },

  ais: {
    endpoint: "wss://stream.aisstream.io/v0/stream",
    // Only these message types, to keep the stream manageable.
    messageTypes: ["PositionReport", "ShipStaticData", "StandardClassBPositionReport"]
  }
};
