/* ------------------------------------------------------------------
   classify.js — working out which of these is a container ship.

   AIS is no help on its own: every cargo ship broadcasts a type in the
   70-79 band, whether it's stacked with boxes, full of grain or a car
   carrier. So we take the ship's name and its size into account too,
   and we're honest about how sure we are.
   ------------------------------------------------------------------ */

window.Classify = (function () {
  const cfg = window.CONFIG.fleet;

  function isCargoType(type) {
    return type >= cfg.cargoTypeRange[0] && type <= cfg.cargoTypeRange[1];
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

  /* Does the name belong to a container line we recognise? */
  function operatorFromName(name) {
    if (!name) return null;
    const n = name.trim().toUpperCase();
    for (const o of cfg.containerOperators) {
      if (n.startsWith(o.match)) return o.operator;
    }
    return null;
  }

  function hasContainerNameShape(name) {
    if (!name) return false;
    const n = name.trim().toUpperCase();
    return cfg.containerNameSuffixes.some(s => n.endsWith(s));
  }

  /* The verdict: is this a box boat, and how confident are we?
     Returns { isContainer, confidence, operator, why }. */
  function classify(v) {
    const operator = operatorFromName(v.name);
    const cargo = isCargoType(v.type);
    const big = v.loaM >= cfg.bigShipLoaM;

    // A recognised name only settles it if the ship also says it's cargo.
    // Several tanker fleets share these prefixes — AL GHARRAFA is an LNG
    // carrier, not a Hapag-Lloyd box boat — and a ship that hasn't sent
    // its static data yet has no type at all, so allow that through.
    if (operator && (cargo || v.type == null)) {
      return {
        isContainer: true,
        confidence: cargo ? "certain" : "likely",
        operator,
        why: cargo ? `${operator} vessel`
                   : `name matches ${operator}, awaiting ship type`
      };
    }
    if (cargo && hasContainerNameShape(v.name)) {
      return {
        isContainer: true, confidence: "likely", operator: null,
        why: "cargo ship with a container-line name"
      };
    }
    if (cargo && big) {
      return {
        isContainer: true, confidence: "possible", operator: null,
        why: `cargo ship, ${Math.round(v.loaM)} m — a box boat or a car carrier`
      };
    }
    return {
      isContainer: false, confidence: "no", operator: null,
      why: typeLabel(v.type)
    };
  }

  /* Is this ship telling us it's bound for Southampton? */
  function boundForSouthampton(destination) {
    if (!destination) return false;
    const d = destination.toUpperCase().replace(/[^A-Z ]/g, " ");
    return cfg.southamptonAliases.some(alias => {
      // Match on word boundaries so "SOU" doesn't catch "SOUTH SHIELDS".
      return new RegExp(`(^| )${alias}( |$)`).test(d);
    });
  }

  return { classify, typeLabel, operatorFromName, isCargoType, boundForSouthampton };
})();
