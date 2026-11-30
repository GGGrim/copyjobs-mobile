// Reine Rechenlogik – kein DOM, kein Capacitor.
// Läuft unverändert in der App, im Browser und in Node (Tests).
// Rechnet mit dem internen Produktformat (aus data/preisliste.json umgewandelt in
// preisformat.js; das Dateiformat beschreibt data/preisliste.schema.json).
//
// Intern wird in 1/100000 € gerechnet, damit Stückpreise wie 0,045 € exakt bleiben.
// Jede Zeile der Aufschlüsselung wird auf Cent gerundet, die Summe ist die Summe
// dieser Zeilen – so stimmt die Anzeige immer mit dem Gesamtbetrag überein.

const F = 100000;
const E = (euro) => Math.round(euro * F);
const zuCent = (e) => Math.round(e / (F / 100));

export const TRENNER = " | ";

// ---------- Varianten ----------

/** Wert mit der größten Zahl darin, z. B. „ca. 80 %“ aus [„ca. 20 %“, „ca. 80 %“]. */
function hoechsterWert(werte) {
  const zahl = (w) => Number(String(w).match(/\d+(?:[.,]\d+)?/)?.[0].replace(",", ".") ?? -Infinity);
  return werte.reduce((max, w) => (zahl(w) > zahl(max) ? w : max), werte[0]);
}

export function standardWahl(p) {
  const wahl = {};
  for (const a of p.auswahl ?? []) wahl[a.name] = a.standard === "hoechster" ? hoechsterWert(a.werte) : a.werte[0];
  if (p.mengenfaktor) wahl[p.mengenfaktor.name] = Object.keys(p.mengenfaktor.werte)[0];
  return wahl;
}

export function variantenSchluessel(p, wahl) {
  return (p.auswahl ?? []).map((a) => wahl[a.name] ?? a.werte[0]).join(TRENNER);
}

/** Preiszeile (Array) für die aktuelle Auswahl, oder null. */
export function preisreihe(p, wahl) {
  if (Array.isArray(p.preise)) return p.preise;
  return p.preise[variantenSchluessel(p, wahl)] ?? null;
}

/** Spaltenköpfe: Staffelgrenzen bzw. Paketgrößen. */
export function mengenpunkte(p) {
  return p.typ === "paket" ? p.pakete : p.staffeln;
}

/** Flächenfaktor (A3 = 2 × A4): verdoppelt Grundpreis UND Papieraufpreis. */
function faktorVon(p, wahl) {
  if (!p.mengenfaktor) return 1;
  return p.mengenfaktor.werte[wahl[p.mengenfaktor.name]] ?? 1;
}

/** Seitenfaktor (beidseitig = 2): verdoppelt nur den Grundpreis, Papier zählt einmal. */
function seitenVon(p, wahl) {
  if (!p.seitenfaktor) return 1;
  return p.seitenfaktor.werte[wahl[p.seitenfaktor.auswahl]] ?? 1;
}

/** Gedruckte A4-Seiten je eingegebener Einheit (z. B. A3 beidseitig = 4) – für die Staffel. */
export function druckFaktor(p, wahl) {
  return faktorVon(p, wahl) * seitenVon(p, wahl);
}

function stufenIndex(punkte, menge) {
  let index = -1;
  punkte.forEach((ab, i) => { if (menge >= ab) index = i; });
  return index;
}

/** Wert eines Aufpreises (Euro bzw. Prozent) für Auswahl und Menge. */
export function aufpreisWert(a, p, wahl, menge) {
  if (a.art === "prozent") return a.prozent;
  if (Array.isArray(a.preise)) {
    const i = stufenIndex(a.staffeln, menge);
    return i < 0 ? 0 : a.preise[i];
  }
  if (a.preis !== null && typeof a.preis === "object") return a.preis[variantenSchluessel(p, wahl)] ?? 0;
  return a.preis ?? 0;
}

/**
 * Paketgröße, nach der eine Menge berechnet wird: die größte Paketgröße ≤ Menge.
 * Hat sie einen Preis, wird anteilig gerechnet. Hat sie keinen (Menge unter dem kleinsten
 * Paket oder diese Größe gibt es nicht, z. B. s/w-Flyer nur als 1000er), wird das nächst-
 * größere Paket mit Preis ganz berechnet (unterMindest = true).
 * @returns { index, unterMindest } oder null, wenn es kein passendes Paket gibt
 *          (z. B. A3-Flyer ab 500 Stück: „Anfrage“)
 */
export function paketStufe(p, reihe, menge) {
  let index = -1;
  p.pakete.forEach((m, i) => { if (m <= menge) index = i; });
  if (index >= 0 && reihe[index] != null) return { index, unterMindest: false };
  const groesser = reihe.findIndex((w, i) => i > index && w != null);
  return groesser < 0 ? null : { index: groesser, unterMindest: true };
}

/**
 * Ist der Preis für diese Auswahl und Spalte (Staffel-/Paketindex) als unsicher markiert?
 * (preisliste.json: varianten[].unsicher – Platzhalter oder auffällige Werte)
 */
export function istUnsicher(p, wahl, spalte) {
  if (!p.unsicher) return false;
  const marke = p.unsicher[Array.isArray(p.preise) ? "" : variantenSchluessel(p, wahl)];
  return marke === true || (Array.isArray(marke) && marke.includes(spalte));
}

/** Günstigster Preis über alle Varianten (für die Produktliste). */
export function abPreis(p) {
  if (!p.preise) return null; // typ "frei": Preis wird eingegeben
  const reihen = Array.isArray(p.preise) ? [p.preise] : Object.values(p.preise);
  const werte = reihen.flat().filter((x) => typeof x === "number");
  return werte.length ? Math.min(...werte) : null;
}

// ---------- Berechnung ----------

/**
 * @param p      Produkt
 * @param menge  eingegebene Menge
 * @param wahl   { Auswahlname: Wert }
 * @param aktiv  Namen der aktivierten Aufpreise
 * @param staffelMenge (optional) Menge, nach der die Preisstufe bestimmt wird – für verknüpfte
 *               Posten die gemeinsame Menge (in Abrechnungseinheiten, A3 = 2). Mindestens die eigene.
 * @param rabattMenge (optional) Menge, nach der der Rabatt pro Vorlage bestimmt wird – für
 *               verknüpfte Posten (z. B. Plakate) die gemeinsame Stückzahl. Mindestens die eigene.
 * @param kleinauftrag false = Kleinauftragsgebühr hier nicht berechnen (die App rechnet sie
 *               einmal pro Auftrag, siehe kleinauftragCent).
 * @returns { ok: true, summeCent, zeilen: [{ text, cent }], ... } oder { ok: false, fehler }
 */
export function berechne(p, menge, wahl = standardWahl(p), aktiv = [], { staffelMenge, rabattMenge, kleinauftrag = true } = {}) {
  if (!(menge > 0) || (!p.dezimal && !Number.isInteger(menge))) {
    return { ok: false, fehler: p.dezimal ? "Bitte eine Menge größer 0 eingeben." : "Bitte eine ganze Zahl ab 1 eingeben." };
  }
  const reihe = preisreihe(p, wahl);
  if (!reihe) return { ok: false, fehler: "Diese Kombination gibt es nicht – bitte Auswahl ändern." };

  const faktor = faktorVon(p, wahl);
  const zeilen = [];
  let abrechnungsMenge, stufenMenge, stufe, stueckpreis = null, hinweis = null, hochgerechnet = false;
  let papierMenge; // Menge für Aufpreise je Stück (Papier): Fläche, ohne Seitenfaktor

  if (p.typ === "paket") {
    const s = paketStufe(p, reihe, menge);
    if (!s) return { ok: false, fehler: "Für diese Menge auf Anfrage." };
    stufe = s.index;
    const paket = p.pakete[stufe];
    stufenMenge = paket;
    if (s.unterMindest) {
      // unter dem kleinsten Paket: das ganze Paket wird berechnet
      abrechnungsMenge = paket;
      hinweis = `Mindestmenge ${paket} ${p.einheit} – berechnet wird das ganze Paket.`;
      zeilen.push({ text: `Paket ${paket} ${p.einheit}`, e: E(reihe[stufe]) });
    } else if (paket === menge) {
      abrechnungsMenge = menge;
      zeilen.push({ text: `Paket ${paket} ${p.einheit}`, e: E(reihe[stufe]) });
    } else {
      // Zwischenmenge: Stückpreis der nächstkleineren Paketgröße × Menge
      // (150 Visitenkarten = 150 × Preis von 100 / 100)
      abrechnungsMenge = menge;
      stueckpreis = reihe[stufe] / paket;
      // über der größten Paketgröße: Preis ist nur hochgerechnet (nicht aus der Liste)
      hochgerechnet = menge > p.pakete[p.pakete.length - 1];
      zeilen.push({
        text: `${formatMenge(menge)} × ${formatStueckpreis(stueckpreis)} (Preis wie ${paket} ${p.einheit})`,
        e: Math.round(E(reihe[stufe]) * menge / paket),
      });
    }
  } else {
    // Grundpreis je gedruckter A4-Seite: Menge × Fläche (A3 = 2) × Seiten (beidseitig = 2).
    // Papieraufpreise zählen nur die Fläche (siehe papierMenge), nicht die Seiten.
    const seiten = seitenVon(p, wahl);
    papierMenge = menge * faktor;
    abrechnungsMenge = papierMenge * seiten;
    stufenMenge = Math.max(staffelMenge ?? 0, abrechnungsMenge);
    stufe = stufenIndex(p.staffeln, stufenMenge);
    if (stufe < 0) {
      const mindestmenge = Math.ceil(p.staffeln[0] / (faktor * seiten));
      return { ok: false, fehler: `Mindestmenge: ${mindestmenge}`, mindestmenge };
    }
    if (reihe[stufe] == null) return { ok: false, fehler: "Für diese Menge nicht verfügbar." };
    stueckpreis = reihe[stufe];
    const mengeText = [formatMenge(menge), faktor !== 1 && `${faktor} (Fläche)`, seiten !== 1 && `${seiten} Seiten`]
      .filter(Boolean).join(" × ");
    zeilen.push({ text: `${mengeText} × ${formatStueckpreis(stueckpreis)}`, e: E(stueckpreis) * abrechnungsMenge });
  }
  papierMenge ??= abrechnungsMenge;

  const gewaehlt = (p.aufpreise ?? []).filter((a) => aktiv.includes(a.name));

  // 1. Aufpreise je Einheit
  for (const a of gewaehlt.filter((a) => a.art === "proStueck")) {
    const wert = aufpreisWert(a, p, wahl, stufenMenge);
    if (!wert) continue;
    zeilen.push({ text: `${a.name}: ${formatMenge(papierMenge)} × ${formatStueckpreis(wert)}`, e: E(wert) * papierMenge });
  }
  const basis = zeilen.reduce((s, z) => s + z.e, 0);

  // 2. Prozent-Aufschläge auf die Basis
  let zwischensumme = basis;
  for (const a of gewaehlt.filter((a) => a.art === "prozent")) {
    const e = Math.round(basis * a.prozent / 100);
    zeilen.push({ text: `${a.name} +${a.prozent} %`, e });
    zwischensumme += e;
  }

  // 3. Rabatt pro Vorlage (nach eingegebener bzw. gemeinsamer Menge verknüpfter Posten)
  const fuerRabatt = Math.max(rabattMenge ?? 0, menge);
  const rabattStufe = [...(p.rabatt ?? [])].sort((x, y) => x.ab - y.ab).filter((r) => fuerRabatt >= r.ab).at(-1);
  if (rabattStufe?.prozent) {
    zeilen.push({ text: `Rabatt ab ${rabattStufe.ab}: −${rabattStufe.prozent} %`, e: -Math.round(zwischensumme * rabattStufe.prozent / 100) });
  }

  // 4. Pauschale Aufpreise
  for (const a of gewaehlt.filter((a) => a.art === "pauschal")) {
    const wert = aufpreisWert(a, p, wahl, abrechnungsMenge);
    if (wert) zeilen.push({ text: a.name, e: E(wert) });
  }

  const fertig = zeilen.map((z) => ({ text: z.text, cent: zuCent(z.e) }));
  let summeCent = fertig.reduce((s, z) => s + z.cent, 0);

  // 5. Kleinauftragsgebühr
  if (kleinauftrag && p.kleinauftrag && summeCent < Math.round(p.kleinauftrag.unter * 100)) {
    const cent = Math.round(p.kleinauftrag.gebuehr * 100);
    fertig.push({ text: `Whatsapp & Email Gebühr (unter ${formatCent(Math.round(p.kleinauftrag.unter * 100))})`, cent });
    summeCent += cent;
  }

  return {
    ok: true, menge, abrechnungsMenge, stufenMenge, faktor, stufe, stueckpreis, zeilen: fertig, summeCent, hinweis,
    hochgerechnet, unsicher: istUnsicher(p, wahl, stufe),
  };
}

/**
 * Stückpreis für eine frei eingegebene Größe (p.wunschgroesse, z. B. Leinwand).
 * Maße werden auf volle Schritte (10 cm) aufgerundet. Der Preis wird über die Fläche
 * zwischen den Standardgrößen der Preisliste interpoliert; über der größten
 * Standardgröße mit der Steigung des letzten Abschnitts weitergerechnet, unter der
 * kleinsten gilt deren Preis.
 * Standardgrößen werden aus den Werten der Auswahl gelesen („40×60 cm“) – das Produkt
 * darf dazu nur diese eine Auswahl haben.
 * @returns { ok, breite, hoehe, stueckpreis } bzw. { ok: false, fehler, breite, hoehe }
 */
export function wunschgroesse(p, breiteCm, hoeheCm) {
  const w = p.wunschgroesse;
  const schritt = w.schritt ?? 10;
  const runde = (cm) => (cm > 0 ? Math.ceil(cm / schritt) * schritt : 0);
  const breite = runde(breiteCm), hoehe = runde(hoeheCm);
  const [maxKurz, maxLang] = [...w.max].sort((a, b) => a - b);
  const kurz = Math.min(breite, hoehe), lang = Math.max(breite, hoehe);
  if (!(kurz > 0)) return { ok: false, fehler: `Maße eingeben (${schritt}-cm-Schritte)`, breite, hoehe };
  if (kurz < (w.min ?? schritt)) return { ok: false, fehler: `Mindestens ${w.min} cm je Seite`, breite, hoehe };
  if (kurz > maxKurz || lang > maxLang) return { ok: false, fehler: `Maximal ${maxKurz}×${maxLang} cm`, breite, hoehe };

  const auswahl = p.auswahl.find((a) => a.name === w.auswahl);
  const punkte = auswahl.werte.map((wert) => {
    const m = String(wert).match(/(\d+)\s*[×x]\s*(\d+)/);
    const preis = p.preise[wert]?.[0];
    return m && preis != null ? [Number(m[1]) * Number(m[2]), preis] : null;
  }).filter(Boolean).sort((a, b) => a[0] - b[0]);
  if (!punkte.length) return { ok: false, fehler: "Keine Standardgrößen mit Preis hinterlegt.", breite, hoehe };

  const flaeche = breite * hoehe;
  let preis;
  if (punkte.length === 1 || flaeche <= punkte[0][0]) {
    preis = punkte[0][1];
  } else {
    let i = punkte.findIndex(([f]) => f >= flaeche);
    if (i < 0) i = punkte.length - 1; // größer als alle: letzten Abschnitt verlängern
    const [f0, p0] = punkte[i - 1], [f1, p1] = punkte[i];
    preis = p0 + (p1 - p0) * (flaeche - f0) / (f1 - f0);
  }
  return { ok: true, breite, hoehe, stueckpreis: Math.round(preis * 100) / 100 };
}

/** Fläche in m² aus Breite × Höhe in cm (0 bei fehlenden/ungültigen Maßen). */
export function flaecheQm(breiteCm, hoeheCm) {
  if (!(breiteCm > 0) || !(hoeheCm > 0)) return 0;
  return (breiteCm * hoeheCm) / 10000;
}

/**
 * Posten mit eingegebenem Preis (typ "frei"): Menge × Stückpreis in Cent.
 * Ungültige oder negative Werte zählen als 0.
 */
export function berechneFrei(menge, preis) {
  if (!(menge > 0) || !(preis > 0)) return 0;
  return Math.round(menge * preis * 100);
}

/**
 * Kleinauftragsgebühr für einen ganzen Auftrag in Cent.
 * @param summeCent Auftragssumme ohne Gebühr
 * @param regel     { unter, gebuehr } in Euro (aus der Preisliste), oder null
 * @returns Gebühr in Cent, 0 wenn nicht fällig (leerer Auftrag zählt nicht)
 */
export function kleinauftragCent(summeCent, regel) {
  if (!regel || !(summeCent > 0)) return 0;
  return summeCent < Math.round(regel.unter * 100) ? Math.round(regel.gebuehr * 100) : 0;
}

/**
 * Preis je eingegebener Einheit (z. B. pro Druck) in Euro – inkl. Aufpreisen je Stück,
 * Prozent-Aufschlägen und Rabatt, aber ohne Pauschalen und Kleinauftragsgebühr.
 * Bei Paketen: Paketpreis / Paketgröße. null, wenn es für Menge/Auswahl keinen Preis gibt.
 */
export function preisProEinheit(p, menge, wahl = standardWahl(p), aktiv = [], { staffelMenge, rabattMenge } = {}) {
  const reihe = preisreihe(p, wahl);
  if (!reihe) return null;
  if (p.typ === "paket") {
    const s = paketStufe(p, reihe, menge);
    return s ? reihe[s.index] / p.pakete[s.index] : null;
  }
  const faktor = faktorVon(p, wahl);
  const seiten = seitenVon(p, wahl);
  const abrechnungsMenge = Math.max(staffelMenge ?? 0, menge * faktor * seiten);
  const stufe = stufenIndex(p.staffeln, abrechnungsMenge);
  if (stufe < 0 || reihe[stufe] == null) return null;

  const gewaehlt = (p.aufpreise ?? []).filter((a) => aktiv.includes(a.name));
  // je eingegebener Einheit: Grundpreis × Seiten + Papier einmal, beides × Fläche
  let preis = reihe[stufe] * seiten;
  for (const a of gewaehlt.filter((a) => a.art === "proStueck")) preis += aufpreisWert(a, p, wahl, abrechnungsMenge);
  const prozent = gewaehlt.filter((a) => a.art === "prozent").reduce((s, a) => s + a.prozent, 0);
  preis *= 1 + prozent / 100;
  const fuerRabatt = Math.max(rabattMenge ?? 0, menge);
  const rabatt = [...(p.rabatt ?? [])].sort((x, y) => x.ab - y.ab).filter((r) => fuerRabatt >= r.ab).at(-1);
  if (rabatt?.prozent) preis *= 1 - rabatt.prozent / 100;
  return preis * faktor;
}

// ---------- Formatierung ----------

const euroFormat = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const stueckFormat = new Intl.NumberFormat("de-DE", {
  style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 3,
});
const mengeFormat = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 });

export const formatCent = (cent) => euroFormat.format(cent / 100);
export const formatStueckpreis = (euro) => stueckFormat.format(euro);
export const formatMenge = (m) => mengeFormat.format(m);
