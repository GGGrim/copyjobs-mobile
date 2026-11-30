import { test } from "node:test";
import assert from "node:assert/strict";
import { berechne, standardWahl, istUnsicher, abPreis, formatCent, preisProEinheit, kleinauftragCent, berechneFrei, flaecheQm, wunschgroesse } from "../www/js/rechner.js";
import { readFileSync } from "node:fs";
import { ausJson, zuJson, formatiereJson, unsicherAnwenden } from "../www/js/preisformat.js";

const lies = (datei) => JSON.parse(readFileSync(new URL(`../www/data/${datei}`, import.meta.url), "utf8"));
const dokument = lies("preisliste.json");
const schema = lies("preisliste.schema.json");
const unsicherDokument = lies("unsichere-preise.json");
const unsicherSchema = lies("unsichere-preise.schema.json");
const produkte = ausJson(dokument);
const unsicherProbleme = unsicherAnwenden(produkte, unsicherDokument);

test("Prüfhinweise liegen getrennt: preisliste.json enthält nur Staffeln und Preise", () => {
  assert.ok(!JSON.stringify(dokument).includes("unsicher"), "preisliste.json darf keine unsicher-Angaben enthalten");
  // Export aus der App bleibt ebenfalls frei davon
  assert.ok(!JSON.stringify(zuJson(produkte, { stand: dokument.stand })).includes("unsicher"));
});

test("unsichere-preise.json: passt zum Schema und jeder Eintrag trifft einen Preis", () => {
  for (const k of unsicherSchema.required) assert.ok(k in unsicherDokument, `${k} fehlt`);
  const felder = unsicherSchema.properties.eintraege.items.properties;
  for (const e of unsicherDokument.eintraege) {
    for (const k of Object.keys(e)) assert.ok(k in felder, `unbekanntes Feld ${k}`);
    assert.ok(e.produkt && e.grund, "produkt und grund sind Pflicht");
  }
  assert.deepEqual(unsicherProbleme, []);
});

const p = (id) => produkte.find((x) => x.id === id);
const sk = p("servicekopie");

test("preisliste.json: Umwandlung JSON → App → JSON ist verlustfrei", () => {
  const zurueck = zuJson(produkte, { stand: dokument.stand, waehrung: dokument.waehrung });
  assert.deepEqual(zurueck, dokument);
  assert.deepEqual(JSON.parse(formatiereJson(zurueck)), dokument); // Export ist gültiges JSON
});

test("preisliste.json passt zum Schema (Pflichtfelder, keine unbekannten Felder)", () => {
  const kopf = schema.properties;
  for (const k of schema.required) assert.ok(k in dokument, `Kopf: ${k} fehlt`);
  for (const k of Object.keys(dokument)) assert.ok(k in kopf, `Kopf: unbekanntes Feld ${k}`);
  assert.equal(dokument.format, kopf.format.const);
  assert.equal(dokument.formatVersion, kopf.formatVersion.const);
  assert.match(dokument.stand, new RegExp(kopf.stand.pattern));

  const ps = schema.$defs.produkt;
  const as = schema.$defs.aufpreis;
  const ids = new Set();
  for (const pr of dokument.produkte) {
    assert.ok(!ids.has(pr.id), `doppelte id ${pr.id}`);
    ids.add(pr.id);
    assert.match(pr.id, new RegExp(ps.properties.id.pattern));
    for (const k of ps.required) assert.ok(k in pr, `${pr.id}: ${k} fehlt`);
    for (const k of Object.keys(pr)) assert.ok(k in ps.properties, `${pr.id}: unbekanntes Feld ${k}`);
    assert.ok(ps.properties.preisart.enum.includes(pr.preisart), `${pr.id}: preisart`);
    if (pr.preisart === "staffel") assert.ok(pr.staffeln && pr.varianten, `${pr.id}: staffeln/varianten`);
    if (pr.preisart === "paket") assert.ok(pr.pakete && pr.varianten, `${pr.id}: pakete/varianten`);
    if (pr.preisart === "frei") assert.ok(!pr.varianten, `${pr.id}: frei ohne varianten`);
    for (const a of pr.aufpreise ?? []) {
      for (const k of Object.keys(a)) assert.ok(k in as.properties, `${pr.id}/${a.name}: unbekanntes Feld ${k}`);
      assert.ok(as.properties.art.enum.includes(a.art), `${pr.id}/${a.name}: art`);
    }
  }
});

test("Alle Preiszeilen passen zu den Spalten", () => {
  for (const pr of produkte) {
    if (pr.typ === "frei") continue; // Preis wird in der App eingegeben
    const n = (pr.typ === "paket" ? pr.pakete : pr.staffeln).length;
    const reihen = Array.isArray(pr.preise) ? [pr.preise] : Object.entries(pr.preise);
    for (const r of reihen) {
      const [name, werte] = Array.isArray(r[1]) ? r : ["(ohne Auswahl)", r];
      assert.equal(werte.length, n, `${pr.id} ${name}`);
    }
    if (!Array.isArray(pr.preise)) {
      // Jede Preiszeile passt zu den Auswahlwerten (Tippfehler fallen auf). Fehlende Kombinationen
      // sind erlaubt und bedeuten „gibt es nicht“ (z. B. Flyer s/w nur A5/A4, kein A3 mit 250 g).
      const auswahl = pr.auswahl ?? [];
      for (const schluessel of Object.keys(pr.preise)) {
        const teile = schluessel.split(" | ");
        assert.equal(teile.length, auswahl.length, `${pr.id}: "${schluessel}"`);
        teile.forEach((w, i) => assert.ok(auswahl[i].werte.includes(w), `${pr.id}: unbekannter Wert "${w}"`));
      }
      // jeder Auswahlwert kommt in mindestens einer Preiszeile vor
      auswahl.forEach((a, i) => a.werte.forEach((w) =>
        assert.ok(Object.keys(pr.preise).some((s) => s.split(" | ")[i] === w), `${pr.id}: ${a.name} "${w}" ohne Preis`)));
    }
    for (const a of pr.aufpreise ?? []) if (a.preise) assert.equal(a.preise.length, a.staffeln.length, `${pr.id} ${a.name}`);
  }
});

test("Servicekopie: Staffel und Grenze 2–10 / ab 10 (Preisliste 2026)", () => {
  const w = { Farbe: "farbig", Seiten: "einseitig", Format: "A4" };
  assert.equal(berechne(sk, 9, w).summeCent, 720);   // 9 × 0,80
  assert.equal(berechne(sk, 10, w).summeCent, 500);  // 10 × 0,50 = 5,00 (keine Gebühr)
  const sw = { Farbe: "s/w", Seiten: "einseitig", Format: "A4" };
  assert.equal(berechne(sk, 1000, sw).summeCent, 4500);                          // 1000 × 0,045
  // beidseitig: 1000 Blatt = 2000 Druckseiten à 1/1 ab 1000: 0,04
  assert.equal(berechne(sk, 1000, { ...sw, Seiten: "beidseitig" }).summeCent, 8000);
  // 500 Blatt farbig beidseitig = 1000 Druckseiten à 4/4 ab 1000: 0,14
  assert.equal(berechne(sk, 500, { ...w, Seiten: "beidseitig" }).summeCent, 14000);
});

test("Beidseitig und A3: Grundpreis je Druckseite, Papieraufpreis je Fläche", () => {
  const sw = (Seiten, Format) => ({ Farbe: "s/w", Seiten, Format });
  // 10 Blatt A4 beidseitig, 80 g: 20 Druckseiten à 0,25 (ab 20), kein Papieraufpreis
  assert.equal(berechne(sk, 10, sw("beidseitig", "A4")).summeCent, 500);
  // ... mit 120 g: Grundpreis doppelt, Papier nur einmal: 20 × 0,25 + 10 × 0,10
  assert.equal(berechne(sk, 10, sw("beidseitig", "A4"), ["120 g"]).summeCent, 600);
  // 10 Blatt A3 einseitig, 120 g: doppelte Fläche → 20 × 0,25 + 20 × 0,10
  assert.equal(berechne(sk, 10, sw("einseitig", "A3"), ["120 g"]).summeCent, 700);
  // 10 Blatt A3 beidseitig, 120 g: Grundpreis × 4 → 40 × 0,25; Papier × 2 → 20 × 0,10
  const r = berechne(sk, 10, sw("beidseitig", "A3"), ["120 g"]);
  assert.equal(r.summeCent, 1200);
  assert.equal(r.abrechnungsMenge, 40);
  // Preis je Blatt A3 beidseitig 120 g: (2 × 0,25 + 0,10) × 2 = 1,20
  assert.ok(Math.abs(preisProEinheit(sk, 10, sw("beidseitig", "A3"), ["120 g"]) - 1.2) < 1e-9);
});

test("A3 zählt doppelt", () => {
  const r = berechne(sk, 30, { Farbe: "s/w", Seiten: "einseitig", Format: "A3" });
  assert.equal(r.abrechnungsMenge, 60);
  assert.equal(r.summeCent, 900); // 60 × 0,15
});

test("Papierzuschlag mit eigener Staffel", () => {
  const r = berechne(sk, 50, { Farbe: "s/w", Seiten: "einseitig", Format: "A4" }, ["300 g"]);
  assert.equal(r.summeCent, 750 + 1250); // 50 × 0,15 + 50 × 0,25
});

test("Kleinauftragsgebühr unter 5 €", () => {
  const r = berechne(sk, 1);
  assert.equal(r.summeCent, 150); // 0,50 + 1,00
  assert.equal(berechne(sk, 100).summeCent, 1000); // 10,00 – keine Gebühr
});

test("Großformat: Schnitt, Same-Day und Rabatt", () => {
  const g = p("grossformat-zeichnung");
  const r = berechne(g, 10, { Format: "A1" }, ["geschnitten", "Same-Day"]);
  // 10 × 4,00 + 10 × 0,20 = 42,00 → +10 % = 46,20 → −10 % = 41,58
  assert.equal(r.summeCent, 4158);
});

test("Plakat-Rabatt ab 5", () => {
  const pl = p("plakat");
  const w = { Format: "A2", Deckung: "ca. 20 %" };
  assert.equal(berechne(pl, 4, w).summeCent, 2000);  // 4 × 5,00, noch kein Rabatt
  assert.equal(berechne(pl, 5, w).summeCent, 2375);  // 5 × 5,00 − 5 %
});

test("Paket: Zwischenmengen nach dem nächstkleineren Paket", () => {
  const v = p("visitenkarten");
  // Beispiel: 100 Stück = 10 € → 150 Stück = 15 €
  assert.equal(berechne(v, 100, { Druck: "1/0" }).summeCent, 1000);
  assert.equal(berechne(v, 150, { Druck: "1/0" }).summeCent, 1500);
  assert.equal(berechne(v, 150, { Druck: "4/4" }).summeCent, 2625);   // 150 × 17,50 / 100
  assert.equal(berechne(v, 200, { Druck: "4/4" }).summeCent, 2450);   // genau ein Paket
  assert.equal(berechne(v, 1500, { Druck: "4/4" }).summeCent, 12675); // 1500 × 84,50 / 1000
  // unter dem kleinsten Paket: ganzes Paket
  const klein = berechne(v, 50, { Druck: "1/0" });
  assert.equal(klein.summeCent, 1000);
  assert.equal(klein.abrechnungsMenge, 100);
  assert.ok(Math.abs(preisProEinheit(v, 150, { Druck: "1/0" }) - 0.10) < 1e-9);
});

test("Flyer: 4-farbig nach Seite 2, s/w nur als 1000er, A3 ab 500 auf Anfrage", () => {
  const f = p("flyer");
  const w = (Farbe, Format, Seiten, Papier) => ({ Farbe, Format, Seiten, Papier });
  assert.equal(berechne(f, 250, w("4-farbig", "A5", "beidseitig", "100 g")).summeCent, 5775);
  assert.equal(berechne(f, 150, w("4-farbig", "A5", "einseitig", "100 g")).summeCent, 2400);
  assert.equal(berechne(f, 175, w("4-farbig", "A5", "einseitig", "100 g")).summeCent, 2800); // 175 × 24,00 / 150
  assert.equal(berechne(f, 1000, w("4-farbig", "A4", "beidseitig", "300 g")).summeCent, 38150);
  // s/w: 80 g wie Preisliste, 100 g = +10 € (A5) / +20 € (A4)
  assert.equal(berechne(f, 1000, w("s/w", "A5", "beidseitig", "80 g")).summeCent, 6150);
  assert.equal(berechne(f, 1000, w("s/w", "A4", "beidseitig", "100 g")).summeCent, 10000);
  const halb = berechne(f, 500, w("s/w", "A4", "einseitig", "80 g"));            // unter 1000: ganzes Paket
  assert.equal(halb.summeCent, 4500);
  assert.equal(halb.abrechnungsMenge, 1000);
  // nicht vorhanden bzw. auf Anfrage
  assert.equal(berechne(f, 600, w("4-farbig", "A3", "einseitig", "100 g")).ok, false);
  assert.equal(berechne(f, 150, w("4-farbig", "A3", "einseitig", "300 g")).ok, false);
  assert.equal(berechne(f, 100, w("4-farbig", "A3", "einseitig", "250 g")).ok, false);
  assert.equal(berechne(f, 100, w("4-farbig", "A5", "einseitig", "80 g")).ok, false);
  assert.equal(berechne(f, 1000, w("s/w", "A6", "einseitig", "80 g")).ok, false);
  // Vorauswahl ist eine gültige Kombination
  assert.ok(berechne(f, 25, standardWahl(f)).ok);
});

test("Bindungen nach Flyer-Preise Seite 1", () => {
  assert.equal(berechne(p("spiralbindung"), 2, { Dicke: "bis 16 mm", Druck: "extern" }).summeCent, 1700);
  assert.equal(berechne(p("hardcover"), 1, { Stärke: "C–D", Druck: "bei uns" }, ["Express (unter 2 Std.)"]).summeCent, 2100);
  assert.equal(berechne(p("fastback"), 1, { Breite: "wide", Druck: "extern" }).summeCent, 1400);
  const druck = p("bindung-druck");
  assert.equal(berechne(druck, 50, { Farbe: "farbig" }).summeCent, 1500);   // bis 50 Seiten 0,30
  assert.equal(berechne(druck, 51, { Farbe: "farbig" }).summeCent, 1275);   // bis 100 Seiten 0,25
  assert.equal(berechne(druck, 120, { Farbe: "s/w" }).summeCent, 1560);     // ab 100 Seiten 0,13 (Platzhalter)
  assert.ok(!p("softcover"));
});

test("Ausweiskopie, Outdoor-Klebefolie, Fotodruck mit Rabatt", () => {
  assert.equal(berechne(p("ausweiskopie"), 2, { Druck: "4/0 (farbig)" }).summeCent, 400);
  const folie = p("outdoor-klebefolie");
  assert.equal(berechne(folie, 1, { Größe: "40×60 cm" }).summeCent, 3000);
  assert.equal(berechne(folie, 2, { Größe: "40×60 cm" }).summeCent, 5700);  // −5 %
  assert.equal(berechne(p("fotodruck"), 5, { Größe: "80×160 cm" }).summeCent, 31500); // 5 × 70 −10 %
  assert.ok(!p("flyer-sw") && !p("flyer-sameday"));
});

test("Laminieren matt +30 %", () => {
  assert.equal(berechne(p("laminieren"), 10, { Format: "A4" }, ["matt"]).summeCent, 1560);
});

test("m²-Produkte mit Kommazahl", () => {
  assert.equal(berechne(p("fotodruck-qm"), 1.5).summeCent, 3675);
  assert.equal(berechne(p("fotodruck"), 1.5).ok, false);
});

test("ab-Preis für die Liste", () => {
  assert.equal(abPreis(sk), 0.04);
  assert.equal(abPreis(p("visitenkarten")), 10);
});

test("Preis pro Einheit (Anzeige unter der Menge)", () => {
  const nah = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);
  const sw = { Farbe: "s/w", Seiten: "einseitig", Format: "A4" };
  nah(preisProEinheit(sk, 1, sw), 0.50);
  nah(preisProEinheit(sk, 50, sw, ["300 g"]), 0.15 + 0.25);
  nah(preisProEinheit(sk, 30, { ...sw, Format: "A3" }), 0.30); // 60 × A4 à 0,15
  nah(preisProEinheit(p("laminieren"), 10, { Format: "A4" }, ["matt"]), 1.56);
  nah(preisProEinheit(p("visitenkarten"), 150, { Druck: "4/4" }), 17.5 / 100);
  nah(preisProEinheit(p("visitenkarten"), 1500, { Druck: "4/4" }), 84.5 / 1000); // über dem größten Paket
});

test("Verknüpfte Posten: gemeinsame Staffelmenge", () => {
  const sw = { Farbe: "s/w", Seiten: "einseitig", Format: "A4" };
  const farbe = { ...sw, Farbe: "farbig" };
  // allein: 30 × 0,25 = 7,50 – zusammen mit 30 Farbkopien (60) gilt "ab 50": 30 × 0,15
  assert.equal(berechne(sk, 30, sw).summeCent, 750);
  const r = berechne(sk, 30, sw, [], { staffelMenge: 60 });
  assert.equal(r.summeCent, 450 + 100); // 4,50 + 1,00 Kleinauftrag (pro Posten)
  assert.equal(berechne(sk, 30, farbe, [], { staffelMenge: 60 }).summeCent, 1050); // 30 × 0,35
  // Papierzuschlag folgt ebenfalls der gemeinsamen Menge (300 g: ab 50 → 0,25)
  assert.equal(berechne(sk, 30, sw, ["300 g"], { staffelMenge: 60 }).summeCent, 450 + 750);
  // kleinere staffelMenge als die eigene Menge ändert nichts
  assert.equal(berechne(sk, 30, sw, [], { staffelMenge: 5 }).summeCent, 750);
  assert.ok(Math.abs(preisProEinheit(sk, 30, sw, [], { staffelMenge: 60 }) - 0.15) < 1e-9);
});

test("Verknüpfte Plakate: gemeinsamer Rabatt pro Vorlage", () => {
  const pl = p("plakat");
  const a1 = { Format: "A1", Deckung: "ca. 80 %" };
  assert.equal(berechne(pl, 3, a1).summeCent, 3600);                       // 3 × 12,00, kein Rabatt
  assert.equal(berechne(pl, 3, a1, [], { rabattMenge: 6 }).summeCent, 3420); // zusammen 6: −5 %
  assert.equal(berechne(pl, 3, a1, [], { rabattMenge: 10 }).summeCent, 3240); // zusammen 10: −10 %
  assert.equal(berechne(pl, 6, a1, [], { rabattMenge: 2 }).summeCent, 6840);  // eigene Menge zählt mindestens
  assert.ok(Math.abs(preisProEinheit(pl, 3, a1, [], { rabattMenge: 6 }) - 11.4) < 1e-9);
});

test("Unsichere Preise: Platzhalter, auffällige Flyer-Werte, hochgerechnete Pakete", () => {
  const druck = p("bindung-druck");
  assert.equal(berechne(druck, 10, { Farbe: "s/w" }).unsicher, false);     // s/w-Preise sind final
  assert.equal(berechne(druck, 10, { Farbe: "farbig" }).unsicher, false);
  const f = p("flyer");
  const a6 = { Farbe: "4-farbig", Format: "A6", Seiten: "einseitig", Papier: "170 g" };
  assert.equal(istUnsicher(f, a6, 7), true);                                // nur die 1000er-Spalte
  assert.equal(berechne(f, 1000, a6).unsicher, true);
  assert.equal(berechne(f, 500, a6).unsicher, false);
  const v = p("visitenkarten");
  assert.equal(berechne(v, 1500, { Druck: "4/4" }).hochgerechnet, true);   // über 1000: hochgerechnet
  assert.equal(berechne(v, 1000, { Druck: "4/4" }).hochgerechnet, false);
  assert.equal(berechne(v, 150, { Druck: "4/4" }).hochgerechnet, false);  // Zwischenmenge nach Regel
  assert.equal(berechne(sk, 10).unsicher, false);
});

test("Umschläge: ein Produkt mit Größe, Rabatt ab 5/10 (auch gemeinsam), Klarsichtfolie eigenes Produkt", () => {
  const u = p("umschlag");
  assert.equal(u.kategorie, "Umschläge");
  assert.deepEqual(u.auswahl[0].werte, ["C6", "C5", "DL", "C4", "B4", "B4 Falte"]);
  assert.equal(berechne(u, 4, { Größe: "C5" }).summeCent, 160);                         // 4 × 0,40, kein Rabatt
  assert.equal(berechne(u, 5, { Größe: "C5" }).summeCent, 190);                         // −5 %
  assert.equal(berechne(u, 10, { Größe: "B4 Falte" }).summeCent, 900);                  // −10 %
  assert.equal(berechne(u, 3, { Größe: "DL" }, [], { rabattMenge: 6 }).summeCent, 114);  // verknüpft: 6 Stück → −5 %
  const k = p("umschlag-klarsichtfolie");
  assert.equal(k.kategorie, "Umschläge");
  assert.equal(berechne(k, 10).summeCent, 135);                                          // 10 × 0,15 −10 %
  for (const alt of ["umschlag-c6", "umschlag-c5", "umschlag-dl", "umschlag-c4", "umschlag-b4", "umschlag-b4-falte"]) {
    assert.ok(!p(alt), `${alt} sollte zusammengeführt sein`);
  }
});

test("Aufkleber: 1,50 € je Stück, unabhängig von der Menge", () => {
  const a = p("aufkleber");
  assert.equal(a.kategorie, "Kopien");
  assert.equal(berechne(a, 1).summeCent, 150);
  assert.equal(berechne(a, 100).summeCent, 15000);
});

test("Kleinauftrag einmal pro Auftrag", () => {
  const sw = { Farbe: "s/w", Seiten: "einseitig", Format: "A4" };
  assert.equal(berechne(sk, 1, sw, [], { kleinauftrag: false }).summeCent, 50); // ohne Gebühr im Posten
  const regel = sk.kleinauftrag;
  assert.equal(kleinauftragCent(0, regel), 0);     // leerer Auftrag: keine Gebühr
  assert.equal(kleinauftragCent(499, regel), 100);
  assert.equal(kleinauftragCent(500, regel), 0);
  assert.equal(kleinauftragCent(100, null), 0);
});

test("Schnitt, AW Arbeitsaufwand und Sonderauftrag", () => {
  const s = p("schnitt");
  assert.equal(berechne(s, 2, { Art: "Stapelschnitt" }).summeCent, 300);
  assert.equal(berechne(s, 3, { Art: "von Hand" }).summeCent, 300);
  assert.equal(p("arbeitsaufwand").typ, "frei");
  assert.equal(abPreis(p("sonderauftrag")), null);
  assert.equal(berechneFrei(1, 12.5), 1250);       // AW: nur Betrag
  assert.equal(berechneFrei(150, 0.045), 675);     // Sonderauftrag: 150 × 0,045 €
  assert.equal(berechneFrei(0, 5), 0);
  assert.equal(berechneFrei(3, -1), 0);
});

test("m² aus Maßen", () => {
  assert.equal(flaecheQm(50, 70), 0.35);
  assert.equal(flaecheQm(0, 70), 0);
  // 2 Plakate à 50 × 70 cm = 0,7 m² × 12,00 € = 8,40 €
  const pl = p("plakat-qm");
  assert.equal(berechne(pl, 2 * flaecheQm(50, 70), { Deckung: "ca. 20 %" }).summeCent, 840);
  for (const id of ["plakat-qm", "fotodruck-qm", "grossformat-zeichnung-qm"]) assert.ok(p(id).masse, id);
  assert.ok(!produkte.some((x) => x.kategorie === "Foto & Leinwand"));
});

test("Deckung ist standardmäßig der höchste Wert", () => {
  assert.equal(standardWahl(p("plakat")).Deckung, "ca. 80 %");
  assert.equal(standardWahl(p("plakat")).Format, "A2"); // andere Auswahl unverändert
  assert.equal(standardWahl(p("plakat-qm")).Deckung, "ca. 80 %");
});

test("Leinwand-Wunschgröße: Fläche interpoliert, 10-cm-Schritte", () => {
  const l = p("leinwand");
  assert.equal(wunschgroesse(l, 40, 60).stueckpreis, 37.5);   // Standardgröße = Listenpreis
  assert.equal(wunschgroesse(l, 60, 40).stueckpreis, 37.5);   // Hochformat/Querformat egal
  assert.equal(wunschgroesse(l, 50, 60).stueckpreis, 40.23);  // 3000 cm² zwischen 40×60 (2400) und 50×70 (3500)
  const r = wunschgroesse(l, 45, 61);                          // → 50 × 70 cm = Standardgröße
  assert.deepEqual([r.breite, r.hoehe, r.stueckpreis], [50, 70, 42.5]);
  assert.equal(wunschgroesse(l, 90, 160).stueckpreis, 137.5); // über 80×160: Steigung weiter
  assert.equal(wunschgroesse(l, 20, 20).stueckpreis, 22.5);   // unter 20×30: kleinster Preis
  assert.equal(wunschgroesse(l, 100, 100).ok, false);         // zu groß
  assert.equal(wunschgroesse(l, 10, 50).ok, false);           // unter Mindestmaß
  assert.equal(wunschgroesse(l, 0, 50).ok, false);
});

test("Formatierung", () => {
  assert.equal(formatCent(3663).replace(/\s/g, " "), "36,63 €");
});
