// Gespeicherte Preisänderungen (aus älteren Preislisten) dürfen neue Inhalte der Preisliste
// nicht verdecken – z. B. neue Leinwandgrößen oder eine neue Staffelstufe.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const speicherDaten = {};
globalThis.localStorage = {
  getItem: (k) => speicherDaten[k] ?? null,
  setItem: (k, v) => { speicherDaten[k] = String(v); },
};

const speicher = await import("../www/js/speicher.js");
const lies = (datei) => JSON.parse(readFileSync(new URL(`../www/data/${datei}`, import.meta.url), "utf8"));
const dokument = lies("preisliste.json");
speicher.setzePreisliste(dokument, lies("unsichere-preise.json"));

// Änderung, wie sie ein Gerät mit der alten Preisliste gespeichert hat (internes Format):
// Leinwand nur mit 4 Größen (20×30 auf 25 € geändert), Papierzuschlag 300 g mit alter 3er-Staffel.
const alteLeinwand = {
  id: "leinwand",
  typ: "staffel",
  preise: { "20×30 cm": [25], "30×40 cm": [27.5], "40×60 cm": [37.5], "60×80 cm": [47.5] },
};
const sk = speicher.produkt("servicekopie");
const alteKopie = {
  id: "servicekopie",
  typ: "staffel",
  preise: sk.preise,
  aufpreise: sk.aufpreise.map((a) => (a.name === "300 g" ? { ...a, staffeln: [1, 10, 50], preise: [0.5, 0.5, 0.5] } : a.name === "250 g" ? { ...a, preise: [0.3, 0.3, 0.2, 0.2] } : a)),
};
speicher.importieren(JSON.stringify([alteLeinwand, alteKopie]));

test("Leinwand: neue Größen bleiben trotz alter Änderung sichtbar", () => {
  const l = speicher.produkt("leinwand");
  assert.equal(Object.keys(l.preise).length, 9);
  assert.deepEqual(l.preise["20×30 cm"], [25]);    // eigene Änderung bleibt
  assert.deepEqual(l.preise["80×160 cm"], [125]);  // neue Größe aus der Datei
  assert.ok(speicher.istGeaendert("leinwand"));
});

test("Unsicherer Preis gilt nach Änderung im Editor als geprüft", () => {
  // Flyer A5 einseitig 135 g: 200 und 250 Stück (Spalten 4 und 5) sind als unsicher eingetragen
  const schl = "4-farbig | A5 | einseitig | 135 g";
  const vorher = speicher.produkt("flyer");
  assert.deepEqual(vorher.unsicher[schl], [4, 5]);
  // wie editor.sammle(): 200 Stück geändert → Spalte 4 bestätigt
  const neu = JSON.parse(JSON.stringify(vorher));
  neu.preise[schl][4] = 44;
  neu.bestaetigt = { [schl]: [4] };
  assert.ok(speicher.speichereProdukt(neu));
  const nachher = speicher.produkt("flyer");
  assert.deepEqual(nachher.unsicher[schl], [5]);   // nur noch die ungeprüfte Spalte
  assert.equal(nachher.preise[schl][4], 44);
  speicher.zuruecksetzen("flyer");
  assert.deepEqual(speicher.produkt("flyer").unsicher[schl], [4, 5]); // zurückgesetzt = wieder unsicher
  // Bindung Druck s/w ist final, also nicht mehr markiert
  assert.ok(!speicher.produkt("bindung-druck").unsicher);
});

test("Papierzuschlag: alte Staffel wird durch die neue ersetzt, passende Änderungen bleiben", () => {
  const k = speicher.produkt("servicekopie");
  const a300 = k.aufpreise.find((a) => a.name === "300 g");
  assert.deepEqual(a300.staffeln, [1, 10, 50, 500]);           // aus der Datei (alte Form passt nicht)
  assert.deepEqual(a300.preise, [0.4, 0.3, 0.25, 0.25]);
  assert.deepEqual(k.aufpreise.find((a) => a.name === "250 g").preise, [0.3, 0.3, 0.2, 0.2]); // passende Änderung bleibt
});
