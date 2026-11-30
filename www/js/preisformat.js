// Umwandlung zwischen der Preisliste als JSON (data/preisliste.json, für die App
// und andere Software, beschrieben in data/preisliste.schema.json) und dem
// internen Format, mit dem rechner.js rechnet.
//
// Unterschiede intern ↔ JSON:
//   typ                 ↔ preisart
//   preise (Objekt mit Schlüsseln "s/w | einseitig")
//                       ↔ varianten: [{ auswahl: { Farbe: "s/w", Seiten: "einseitig" }, preise: [...] }]
//   aufpreis.preis als Objekt je Variante
//                       ↔ aufpreis.varianten: [{ auswahl: {...}, preis }]
//   gruppen             ↔ standardBeschriftung
//   masse               ↔ masseEingabe
// Alles andere heißt gleich.
//
// Unsichere Preise stehen NICHT in der Preisliste, sondern in data/unsichere-preise.json
// (siehe unsicherAnwenden). Intern: p.unsicher { Variante: true | [Spalten] } und
// p.unsicherGrund { Variante: Text }; Variante "" bei Produkten ohne Auswahl.

export const FORMAT = "produktrechner-preisliste";
export const FORMAT_VERSION = 1;

const TRENNER = " | ";

const kopie = (x) => JSON.parse(JSON.stringify(x));
const schluessel = (auswahl, werte) => auswahl.map((a) => werte[a.name]).join(TRENNER);
const auswahlAus = (auswahl, schl) => {
  const teile = schl.split(TRENNER);
  return Object.fromEntries(auswahl.map((a, i) => [a.name, teile[i]]));
};

// Felder, die in beiden Formaten gleich heißen (in dieser Reihenfolge im JSON)
const GLEICH_VORNE = ["id", "name", "kategorie", "einheit", "hinweis"];
const GLEICH_HINTEN = ["staffeln", "pakete", "auswahl", "mengenfaktor", "seitenfaktor"];
const GLEICH_ZUSATZ = ["rabatt", "kleinauftrag", "dezimal", "wunschgroesse", "mitMenge"];

/** JSON-Dokument → interne Produktliste. Wirft bei grob falscher Struktur. */
export function ausJson(dokument) {
  if (!dokument || typeof dokument !== "object" || !Array.isArray(dokument.produkte)) {
    throw new Error("Das ist keine Preisliste (\"produkte\" fehlt).");
  }
  if (dokument.format && dokument.format !== FORMAT) throw new Error(`Unbekanntes Format \"${dokument.format}\".`);
  return dokument.produkte.map(produktAusJson);
}

function produktAusJson(j) {
  if (!j || !j.id || !j.preisart) throw new Error(`Produkt ohne id/preisart: ${JSON.stringify(j).slice(0, 60)}`);
  const p = {};
  for (const k of GLEICH_VORNE) if (j[k] !== undefined) p[k] = kopie(j[k]);
  p.typ = j.preisart;
  for (const k of GLEICH_HINTEN) if (j[k] !== undefined) p[k] = kopie(j[k]);

  const auswahl = j.auswahl ?? [];
  if (j.varianten) {
    p.preise = auswahl.length
      ? Object.fromEntries(j.varianten.map((v) => [schluessel(auswahl, v.auswahl ?? {}), kopie(v.preise)]))
      : kopie(j.varianten[0]?.preise ?? []);
  }
  if (j.standardBeschriftung) p.gruppen = kopie(j.standardBeschriftung);
  if (j.aufpreise) {
    p.aufpreise = j.aufpreise.map((a) => {
      const n = kopie(a);
      if (a.varianten) {
        delete n.varianten;
        n.preis = Object.fromEntries(a.varianten.map((v) => [schluessel(auswahl, v.auswahl), v.preis]));
      }
      return n;
    });
  }
  for (const k of GLEICH_ZUSATZ) if (j[k] !== undefined) p[k] = kopie(j[k]);
  if (j.masseEingabe) p.masse = true;
  return p;
}

/** Interne Produktliste → JSON-Dokument (für Export und data/preisliste.json). */
export function zuJson(produkte, meta = {}) {
  return {
    $schema: "./preisliste.schema.json",
    format: FORMAT,
    formatVersion: FORMAT_VERSION,
    stand: meta.stand ?? new Date().toISOString().slice(0, 10),
    waehrung: meta.waehrung ?? "EUR",
    produkte: produkte.map(produktZuJson),
  };
}

function produktZuJson(p) {
  const j = {};
  for (const k of GLEICH_VORNE) if (p[k] !== undefined) j[k] = kopie(p[k]);
  j.preisart = p.typ;
  for (const k of GLEICH_HINTEN) if (p[k] !== undefined) j[k] = kopie(p[k]);

  const auswahl = p.auswahl ?? [];
  if (p.preise !== undefined) {
    j.varianten = Array.isArray(p.preise)
      ? [{ auswahl: {}, preise: kopie(p.preise) }]
      : Object.entries(p.preise).map(([schl, preise]) => ({ auswahl: auswahlAus(auswahl, schl), preise: kopie(preise) }));
  }
  if (p.gruppen) j.standardBeschriftung = kopie(p.gruppen);
  if (p.aufpreise) {
    j.aufpreise = p.aufpreise.map((a) => {
      const n = kopie(a);
      if (a.preis !== null && typeof a.preis === "object") {
        delete n.preis;
        n.varianten = Object.entries(a.preis).map(([schl, preis]) => ({ auswahl: auswahlAus(auswahl, schl), preis }));
      }
      return n;
    });
  }
  for (const k of GLEICH_ZUSATZ) if (p[k] !== undefined) j[k] = kopie(p[k]);
  if (p.masse) j.masseEingabe = true;
  return j;
}

export const FORMAT_UNSICHER = "produktrechner-unsichere-preise";

/**
 * Überträgt die Prüfhinweise aus data/unsichere-preise.json auf die (internen) Produkte:
 * p.unsicher { Variante: true | [Spalten] } und p.unsicherGrund { Variante: Text }.
 * Einträge zu unbekannten Produkten, Varianten oder Mengen werden übersprungen und gemeldet.
 * @returns Liste der übersprungenen Einträge (Texte) – leer, wenn alles passt
 */
export function unsicherAnwenden(produkte, dokument) {
  const probleme = [];
  if (!dokument) return probleme;
  if (dokument.format !== FORMAT_UNSICHER || !Array.isArray(dokument.eintraege)) {
    throw new Error("Das ist keine Datei mit unsicheren Preisen.");
  }
  for (const e of dokument.eintraege) {
    const p = produkte.find((x) => x.id === e.produkt);
    if (!p?.preise) { probleme.push(`${e.produkt}: Produkt unbekannt`); continue; }
    const schl = Array.isArray(p.preise) ? "" : schluessel(p.auswahl ?? [], e.auswahl ?? {});
    const reihe = Array.isArray(p.preise) ? p.preise : p.preise[schl];
    if (!reihe) { probleme.push(`${e.produkt}: Variante "${schl}" unbekannt`); continue; }
    const punkte = p.typ === "paket" ? p.pakete : p.staffeln;
    let marke = true;
    if (e.mengen) {
      marke = e.mengen.map((m) => punkte.indexOf(m));
      if (marke.some((i) => i < 0)) { probleme.push(`${e.produkt} "${schl}": Menge unbekannt`); marke = marke.filter((i) => i >= 0); }
      if (!marke.length) continue;
    }
    p.unsicher ??= {};
    p.unsicherGrund ??= {};
    const alt = p.unsicher[schl];
    p.unsicher[schl] = alt === true || marke === true ? true : [...new Set([...(alt ?? []), ...marke])].sort((a, b) => a - b);
    p.unsicherGrund[schl] = e.grund;
  }
  return probleme;
}

/**
 * Gut lesbares JSON: kurze Arrays/Objekte (z. B. Preiszeilen) bleiben in einer Zeile,
 * alles andere wird eingerückt. Ergebnis ist normales, gültiges JSON.
 */
export function formatiereJson(wert, einzug = "", breite = 110) {
  if (wert === null || typeof wert !== "object") return JSON.stringify(wert);
  const innen = einzug + "  ";
  const istArray = Array.isArray(wert);
  const teile = istArray
    ? wert.map((v) => formatiereJson(v, innen, breite))
    : Object.entries(wert).filter(([, v]) => v !== undefined).map(([k, v]) => `${JSON.stringify(k)}: ${formatiereJson(v, innen, breite)}`);
  if (!teile.length) return istArray ? "[]" : "{}";
  const [auf, zu] = istArray ? ["[", "]"] : ["{ ", " }"];
  const zeile = `${auf}${teile.join(", ")}${zu}`;
  if (!zeile.includes("\n") && einzug.length + zeile.length <= breite) return zeile;
  return `${istArray ? "[" : "{"}\n${teile.map((t) => innen + t).join(",\n")}\n${einzug}${istArray ? "]" : "}"}`;
}
