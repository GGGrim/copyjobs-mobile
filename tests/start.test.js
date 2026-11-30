// Startet die App-Oberfläche (app.js) ohne Browser mit einer minimalen Attrappe des DOM
// und prüft, was beim Start in der Liste steht.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const wurzel = new URL("../www/", import.meta.url);
const els = {};
const element = (sel) => ({
  innerHTML: "", textContent: "", value: "", hidden: false, disabled: false, dataset: {},
  style: { setProperty() {}, removeProperty() {} },
  classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
  addEventListener() {}, setAttribute() {}, querySelector: (s) => element(`${sel} ${s}`), querySelectorAll: () => [],
  offsetHeight: 50, scrollIntoView() {}, focus() {}, click() {},
});
globalThis.document = {
  querySelector: (s) => (els[s] ??= element(s)), querySelectorAll: () => [],
  documentElement: { dataset: {}, style: { setProperty() {}, removeProperty() {} } },
  addEventListener() {}, createElement: () => element("neu"), activeElement: null,
};
globalThis.window = { addEventListener() {}, scrollTo() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
globalThis.history = { pushState() {}, back() {} };
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.ResizeObserver = class { observe() {} };
globalThis.requestAnimationFrame = () => {};
// liefert die angefragte Datei aus www/ (data/preisliste.json, data/unsichere-preise.json)
globalThis.fetch = async (url) => ({
  ok: true,
  json: async () => JSON.parse(readFileSync(new URL(String(url), wurzel), "utf8")),
});

await import(new URL("js/app.js", wurzel));
const liste = els["#liste"].innerHTML;

test("Start: s/w- und Farbkopie stehen in der Liste", () => {
  assert.match(liste, /Schwarzweiß-Kopie/);
  assert.match(liste, /Farbkopie/);
  assert.equal((liste.match(/data-uid=/g) ?? []).length, 2);
});

test("Start: die beiden Standard-Posten sind verknüpft", () => {
  assert.match(liste, /class="posten link-unten"/);           // oberer Posten verknüpft mit dem nächsten
  assert.match(liste, /class="posten link-oben"/);            // unterer Posten
  assert.match(liste, /class="verknuepfen aktiv"/);           // Ketten-Knopf aktiv
});
