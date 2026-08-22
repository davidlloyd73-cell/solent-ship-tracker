/* ------------------------------------------------------------------
   classify.js — working out what sort of ship this is.

   AIS is only half the answer. Every cargo ship broadcasts a type in
   the 70-79 band whether it's stacked with boxes, full of grain or a
   car carrier; every passenger ship broadcasts 60-69 whether it's the
   Queen Mary 2 or the Ryde hovercraft. So the type narrows it down and
   the name settles it — and where the name doesn't settle it, we say
   so rather than guessing.
   ------------------------------------------------------------------ */

window.Classify = (function () {
  const cfg = window.CONFIG.fleet;

  const CATEGORIES = {
    container: { label: "Container ship", key: "container" },
    cruise:    { label: "Cruise ship",    key: "cruise" },
    ferry:     { label: "Ferry",          key: "ferry" },
    unknown:   { label: "Identifying…",   key: "unknown" },
    other:     { label: "Other vessel",   key: "other" }
  };

  function isCargoType(type) {
    return type >= cfg.cargoTypeRange[0] && type <= cfg.cargoTypeRange[1];
  }
  function isPassengerType(type) {
    return type >= cfg.passengerTypeRange[0] && type <= cfg.passengerTypeRange[1];
  }

  /* Ship type, in words, for the ones we're likely to meet. */
  function typeLabel(type) {
    if (type == null) return "Unknown";
    if (type >= 70 && type <= 79) return "Cargo";
    if (type >= 80 && type <= 89) return "Tanker";
    if (type >= 60 && type <= 69) return "Passenger";
    if (type >= 40 && type <= 49) return "High-speed craft";
    if (type >= 30 && type <= 39) return "Fishing / tug / sailing";
    if (type >= 50 && type <= 59) return "Service";
    return "Other";
  }

  const clean = name => (name || "").trim().toUpperCase();

  function operatorFrom(name, list) {
    const n = clean(name);
    if (!n) return null;
    for (const o of list) {
      if (n.startsWith(o.match)) return o.operator;
    }
    return null;
  }

  function endsWithAny(name, suffixes) {
    const n = clean(name);
    return !!n && suffixes.some(s => n.endsWith(s));
  }

  function isNamed(name, list) {
    const n = clean(name);
    return !!n && list.includes(n);
  }

  function startsWithAny(name, prefixes) {
    const n = clean(name);
    return !!n && prefixes.some(p => n.startsWith(p));
  }

  function verdict(category, confidence, operator, why) {
    return {
      category, confidence, operator, why,
      label: CATEGORIES[category].label,
      isContainer: category === "container",
      isCruise: category === "cruise",
      isFerry: category === "ferry",
      isUnknown: category === "unknown"
    };
  }

  /* What is it, and how sure are we? */
  function classify(v) {
    const name = clean(v.name);
    const cargo = isCargoType(v.type);
    const passenger = isPassengerType(v.type);
    const loa = v.loaM || 0;
    const noType = v.type == null;

    /* --- ferries ------------------------------------------------- */
    // Checked first: they're passenger ships, and the cross-Channel
    // boats are big enough to pass the cruise size test.
    if (isNamed(name, cfg.ferryShipNames)) {
      return verdict("ferry", "certain", null, "Solent or Channel ferry");
    }
    if ((passenger || noType) && startsWithAny(name, cfg.ferryNamePrefixes)) {
      return verdict("ferry", "likely", null, "name matches a local ferry");
    }

    /* --- cruise ships -------------------------------------------- */
    if (isNamed(name, cfg.cruiseShipNames)) {
      return verdict("cruise", passenger || noType ? "certain" : "likely",
                     null, "known Southampton cruise ship");
    }
    const cruiseOp = operatorFrom(name, cfg.cruiseOperators);
    if (cruiseOp && passenger) {
      return verdict("cruise", "certain", cruiseOp, `${cruiseOp} ship`);
    }
    if (endsWithAny(name, cfg.cruiseNameSuffixes) && (passenger || noType)) {
      const op = name.endsWith(" OF THE SEAS") ? "Royal Caribbean" : "Princess Cruises";
      return verdict("cruise", passenger ? "certain" : "likely", op, `${op} ship`);
    }
    if (passenger && loa >= cfg.cruiseLoaM) {
      return verdict("cruise", "likely", null,
                     `passenger ship, ${Math.round(loa)} m — too big for a ferry`);
    }
    if (passenger) {
      // Small passenger vessel: a ferry, a pilot boat, an excursion trip.
      return verdict("ferry", loa ? "possible" : "possible", null,
                     "small passenger vessel");
    }

    /* --- container ships ------------------------------------------ */
    // A recognised name only settles it if the ship also says it's cargo.
    // Several tanker fleets share these prefixes — AL GHARRAFA is an LNG
    // carrier, not a Hapag-Lloyd box boat.
    const boxOp = operatorFrom(name, cfg.containerOperators);
    if (boxOp && (cargo || noType)) {
      return verdict("container", cargo ? "certain" : "likely", boxOp,
                     cargo ? `${boxOp} vessel`
                           : `name matches ${boxOp}, awaiting ship type`);
    }
    if (cargo && endsWithAny(name, cfg.containerNameSuffixes)) {
      return verdict("container", "likely", null,
                     "cargo ship with a container-line name");
    }
    if (cargo && loa >= cfg.bigShipLoaM) {
      return verdict("container", "possible", null,
                     `cargo ship, ${Math.round(loa)} m — a box boat or a car carrier`);
    }

    // Nothing has identified it yet. A ship broadcasts its position every
    // few seconds but its name, type and size only every six minutes, so
    // for the first few minutes of its life every vessel looks like this.
    // It must not be silently dropped — the ship you can see out of the
    // window may well be one of these.
    if (noType) {
      return verdict("unknown", "unknown", null,
                     name ? "waiting for this ship to say what it is"
                          : "waiting for name and type");
    }

    return verdict("other", "no", null, typeLabel(v.type));
  }

  /* Is this ship telling us it's bound for Southampton? */
  function boundForSouthampton(destination) {
    if (!destination) return false;
    const d = destination.toUpperCase().replace(/[^A-Z ]/g, " ");
    return cfg.southamptonAliases.some(alias =>
      new RegExp(`(^| )${alias}( |$)`).test(d));
  }

  return { classify, typeLabel, isCargoType, isPassengerType,
           boundForSouthampton, CATEGORIES };
})();
