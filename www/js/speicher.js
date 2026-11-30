// Preisliste und Preisänderungen aus der App.
// Grundlage ist immer data/preisliste.json (wird beim Start geladen). Preise, die in
// der App geändert werden, liegen zusätzlich im Gerät (localStorage) und ersetzen
// dann die Preise aus der Datei.

import { ausJson, zuJson, formatiereJson, unsicherAnwenden } from "./preisformat.js";

export const PREISLISTE_URL = "data/preisliste.json";
// Prüfhinweise zu Platzhaltern/auffälligen Preisen – bewusst NICHT Teil der Preisliste
export const UNSICHER_URL = "data/unsichere-preise.json";
const SCHLUESSEL = "preis-aenderungen-v1";

let standard = [];     // Produkte aus preisliste.json (internes Format)
let kopfdaten = {};    // stand, waehrung … aus preisliste.json

/** Lädt Preisliste und Prüfhinweise (muss vor allem anderen einmal aufgerufen werden). */
export async function ladePreisliste(url = PREISLISTE_URL, unsicherUrl = UNSICHER_URL) {
  const antwort = await fetch(url, { cache: "no-cache" });
  if (!antwort.ok) throw new Error(`Preisliste nicht gefunden (${antwort.status}).`);
  const preisliste = await antwort.json();
  // Prüfhinweise sind optional: fehlen sie oder sind sie fehlerhaft, läuft die App ohne Markierungen
  let unsicher = null;
  try {
    const a = await fetch(unsicherUrl, { cache: "no-cache" });
    if (a.ok) unsicher = await a.json();
  } catch { /* egal */ }
  setzePreisliste(preisliste, unsicher);
}

/** Setzt die Preisliste direkt aus JSON-Dokumenten (auch für Tests). */
export function setzePreisliste(dokument, unsicherDokument = null) {
  standard = ausJson(dokument);
  try {
    const probleme = unsicherAnwenden(standard, unsicherDokument);
    if (probleme.length) console.warn("unsichere-preise.json:", probleme);
  } catch (e) {
    console.warn("unsichere-preise.json ignoriert:", e.message);
  }
  const { produkte, ...rest } = dokument;
  kopfdaten = rest;
}

function ladeAenderungen() {
  try { return JSON.parse(localStorage.getItem(SCHLUESSEL)) ?? {}; } catch { return {}; }
}

let aenderungen = ladeAenderungen();

/**
 * Web-App: Es gilt nur die zentrale preisliste.json. Gespeicherte Geräte-Änderungen
 * werden ignoriert (aber nicht gelöscht).
 */
export function nurZentralePreisliste() {
  aenderungen = {};
}

function sichern() {
  try {
    localStorage.setItem(SCHLUESSEL, JSON.stringify(aenderungen));
    return true;
  } catch {
    return false;
  }
}

const kopie = (x) => JSON.parse(JSON.stringify(x));

// Felder, die der Preis-Editor ändert. Alles andere (Name, Kategorie, Auswahl,
// Wunschgröße, Maße …) kommt immer aus preisliste.json, damit neue Funktionen und
// Umsortierungen dort auch für bereits geänderte Produkte greifen.
// "bestaetigt": im Editor geprüfte (geänderte) unsichere Preise { Variante: [Spalten] }
const PREISFELDER = ["preise", "aufpreise", "rabatt", "kleinauftrag", "bestaetigt"];
const nurPreise = (p) => Object.fromEntries(PREISFELDER.filter((k) => k in p).map((k) => [k, p[k]]));
const gleichePreise = (a, b) => JSON.stringify(nurPreise(a)) === JSON.stringify(nurPreise(b));

export function alleProdukte() {
  return standard.map((p) => (aenderungen[p.id] ? mitAenderungen(p, aenderungen[p.id]) : p));
}

// ---------- Gespeicherte Preisänderungen mit der aktuellen Preisliste zusammenführen ----------
// Ändert sich preisliste.json (neue Größen, neue Staffeln …), dürfen alte Geräte-Änderungen
// nichts verdecken: übernommen wird eine geänderte Zeile nur, wenn sie zur aktuellen Struktur
// passt (gleiche Variante, gleich viele Spalten). Alles andere kommt aus der Datei.

const passendeReihe = (std, gesp) => (Array.isArray(gesp) && gesp.length === std.length ? gesp : std);

function mischePreise(std, gesp) {
  if (Array.isArray(std)) return passendeReihe(std, gesp);
  return Object.fromEntries(Object.entries(std).map(([variante, reihe]) => [variante, passendeReihe(reihe, gesp?.[variante])]));
}

/** Gleiche Form = gleiche Art, gleiche Staffeln und gleicher Preis-Typ (Zahl, Liste oder je Variante). */
function gleicheForm(s, g) {
  const form = (a) => JSON.stringify([a.art, a.staffeln ?? null, a.preise?.length ?? null,
    a.preis !== null && typeof a.preis === "object" ? Object.keys(a.preis) : typeof a.preis]);
  return form(s) === form(g);
}

function mitAenderungen(std, a) {
  const neu = { ...std };
  if ("preise" in a && std.preise) neu.preise = mischePreise(std.preise, a.preise);
  if (Array.isArray(a.aufpreise) && std.aufpreise) {
    neu.aufpreise = std.aufpreise.map((s) => {
      const g = a.aufpreise.find((x) => x?.name === s.name);
      return g && gleicheForm(s, g) ? g : s;
    });
  }
  if (Array.isArray(a.rabatt) && std.rabatt) {
    const gleicheStufen = a.rabatt.length === std.rabatt.length && a.rabatt.every((r, i) => r.ab === std.rabatt[i].ab);
    neu.rabatt = gleicheStufen ? a.rabatt : std.rabatt;
  }
  if (a.kleinauftrag && std.kleinauftrag) neu.kleinauftrag = a.kleinauftrag;
  if (a.bestaetigt && std.unsicher) {
    // Unsicher-Markierungen aus der Datei, abzüglich der auf dem Gerät geprüften Preise
    neu.bestaetigt = a.bestaetigt;
    const spalten = (std.preise && (Array.isArray(std.preise) ? std.preise : Object.values(std.preise)[0])) ?? [];
    neu.unsicher = Object.fromEntries(Object.entries(std.unsicher).map(([schl, marke]) => {
      const offen = (marke === true ? spalten.map((_, i) => i) : marke).filter((i) => !a.bestaetigt[schl]?.includes(i));
      return [schl, offen.length ? offen : null];
    }).filter(([, offen]) => offen));
  }
  return neu;
}

export function produkt(id) {
  return alleProdukte().find((p) => p.id === id);
}

export function standardProdukt(id) {
  return kopie(standard.find((p) => p.id === id));
}

export function istGeaendert(id) {
  return id in aenderungen;
}

export function anzahlGeaendert() {
  return Object.keys(aenderungen).length;
}

/** Stand der geladenen Preisliste, z. B. "2026-11-21". */
export function stand() {
  return kopfdaten.stand ?? "";
}

function uebernimm(p) {
  const std = standard.find((s) => s.id === p.id);
  if (!std) return false;
  if (gleichePreise(std, p)) delete aenderungen[p.id];
  else aenderungen[p.id] = kopie(nurPreise(p));
  return true;
}

/** Speichert ein bearbeitetes Produkt. Gibt false zurück, wenn der Speicher nicht geht. */
export function speichereProdukt(p) {
  return uebernimm(p) && sichern();
}

export function zuruecksetzen(id) {
  delete aenderungen[id];
  return sichern();
}

export function allesZuruecksetzen() {
  aenderungen = {};
  return sichern();
}

/**
 * Komplette aktuelle Preisliste (inkl. Änderungen auf diesem Gerät) im Format von
 * preisliste.json – kann die Datei direkt ersetzen und von anderer Software gelesen werden.
 */
export function exportieren() {
  return formatiereJson(zuJson(alleProdukte(), { waehrung: kopfdaten.waehrung })) + "\n";
}

/**
 * Übernimmt eine exportierte Preisliste (Format preisliste.json; ältere Exporte als
 * reine Produktliste gehen auch). Unbekannte Produkte werden ignoriert.
 */
export function importieren(text) {
  const daten = JSON.parse(text);
  const liste = Array.isArray(daten) ? daten : ausJson(daten);
  let anzahl = 0;
  for (const p of liste) {
    if (!p || typeof p !== "object" || p.typ === "frei") continue;
    if (uebernimm(p)) anzahl++;
  }
  if (!sichern()) throw new Error("Speichern auf dem Gerät nicht möglich.");
  return anzahl;
}
