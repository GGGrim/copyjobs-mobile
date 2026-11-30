// Darstellung (Farbschema, hoher Kontrast, Akzentfarbe).
// Absichtlich KEIN Modul: wird synchron im <head> geladen, damit das Schema schon
// vor dem ersten Zeichnen gesetzt ist (kein heller Blitz im Dark Mode).
//
// Setzt am <html>-Element:
//   data-thema="hell" | "dunkel" | "amoled"   (bei „Automatisch“ nach Systemeinstellung)
//   data-kontrast="hoch"                       (wenn hoher Kontrast an ist)
//   style: --blau, --blau-hell, --auf-blau     (Akzentfarbe, außer bei hohem Kontrast)
//   data-layout="unten"                        (Liste beginnt unten, Summe oben)
(function () {
  var SCHLUESSEL = "darstellung-v1";
  var STANDARD = { thema: "auto", kontrast: false, akzent: "blau", layout: "oben", hcFarbe: "weiss" };

  // Hervorhebung bei hohem Kontrast (dunkle Schemata): Umrisse, Auswahl, Akzent
  var HC_FARBEN = {
    weiss: { linie: "#ffffff", hell: "#3a3a3a" },
    gelb:  { linie: "#ffd400", hell: "#3d3300" },
  };
  var systemDunkel = window.matchMedia("(prefers-color-scheme: dark)");

  // Vorgegebene Akzentfarben: je eine Variante für helle und dunkle Schemata
  var FARBEN = {
    blau:    { name: "Blau",    hell: "#1f6feb", dunkel: "#4c8dff" },
    tuerkis: { name: "Türkis",  hell: "#0e7c86", dunkel: "#39c5cf" },
    gruen:   { name: "Grün",    hell: "#1a7f37", dunkel: "#3fb950" },
    orange:  { name: "Orange",  hell: "#bc4c00", dunkel: "#f0883e" },
    rot:     { name: "Rot",     hell: "#cf222e", dunkel: "#ff7b72" },
    pink:    { name: "Pink",    hell: "#bf3989", dunkel: "#f778ba" },
    violett: { name: "Violett", hell: "#8250df", dunkel: "#a371f7" },
    graphit: { name: "Graphit", hell: "#57606a", dunkel: "#9ea7b3" },
  };

  /** "#abc" / "abc" / "#aabbcc" → "#aabbcc", sonst null */
  function normHex(text) {
    var t = String(text || "").trim().replace(/^#/, "").toLowerCase();
    if (/^[0-9a-f]{3}$/.test(t)) t = t.replace(/./g, "$&$&");
    return /^[0-9a-f]{6}$/.test(t) ? "#" + t : null;
  }

  /** Text auf der Farbe: Schwarz bei hellen Farben, sonst Weiß (nach Helligkeit nach WCAG). */
  function textAuf(hex) {
    var kanal = function (i) {
      var c = parseInt(hex.substr(i, 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    var l = 0.2126 * kanal(1) + 0.7152 * kanal(3) + 0.0722 * kanal(5);
    return l > 0.4 ? "#000000" : "#ffffff";
  }

  /** Akzentfarbe (Name aus FARBEN oder HEX) für das Schema als HEX. */
  function akzentHex(akzent, dunkel) {
    var f = FARBEN[akzent];
    if (f) return dunkel ? f.dunkel : f.hell;
    return normHex(akzent) || FARBEN.blau[dunkel ? "dunkel" : "hell"];
  }

  function lade() {
    try {
      var d = JSON.parse(localStorage.getItem(SCHLUESSEL));
      return Object.assign({}, STANDARD, d || {});
    } catch (e) {
      return Object.assign({}, STANDARD);
    }
  }

  function anwenden(d) {
    var html = document.documentElement;
    var thema = d.thema === "auto" ? (systemDunkel.matches ? "dunkel" : "hell") : d.thema;
    html.dataset.thema = thema;
    if (d.kontrast) html.dataset.kontrast = "hoch";
    else delete html.dataset.kontrast;
    if (d.layout === "unten") html.dataset.layout = "unten";
    else delete html.dataset.layout;

    // Akzentfarbe. Bei hohem Kontrast stattdessen die gewählte Hervorhebung (Weiß/Gelb) in
    // dunklen Schemata; im hellen Schema bleiben die kontrastgeprüften Farben aus dem CSS.
    html.style.removeProperty("--linie");
    if (d.kontrast) {
      var hc = HC_FARBEN[d.hcFarbe] || HC_FARBEN.weiss;
      if (thema !== "hell") {
        html.style.setProperty("--linie", hc.linie);
        html.style.setProperty("--blau", hc.linie);
        html.style.setProperty("--blau-hell", hc.hell);
        html.style.setProperty("--auf-blau", "#000000");
      } else {
        html.style.removeProperty("--blau");
        html.style.removeProperty("--blau-hell");
        html.style.removeProperty("--auf-blau");
      }
    } else {
      var farbe = akzentHex(d.akzent, thema !== "hell");
      html.style.setProperty("--blau", farbe);
      html.style.setProperty("--blau-hell", "color-mix(in srgb, " + farbe + " 16%, var(--flaeche))");
      html.style.setProperty("--auf-blau", textAuf(farbe));
    }

    // Farbe der Android-Statusleiste / Browserleiste
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = { hell: "#f6f8fa", dunkel: "#0d1117", amoled: "#000000" }[thema];
  }

  function setze(aenderung) {
    var d = Object.assign(lade(), aenderung);
    try { localStorage.setItem(SCHLUESSEL, JSON.stringify(d)); } catch (e) { /* egal */ }
    anwenden(d);
    return d;
  }

  systemDunkel.addEventListener("change", function () { anwenden(lade()); });
  anwenden(lade());

  window.darstellung = {
    lade: lade, setze: setze, FARBEN: FARBEN, normHex: normHex,
    /** aktuell wirksame Akzentfarbe als HEX (für den Farbwähler) */
    akzentHex: function () {
      var d = lade();
      return akzentHex(d.akzent, document.documentElement.dataset.thema !== "hell");
    },
  };
})();
