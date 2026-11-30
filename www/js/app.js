// Oberfläche: eine Liste von Posten mit Mengeneingabe direkt in der Liste.
// Die eigentliche Rechnung steckt komplett in rechner.js,
// die Preise in data/preisliste.json (geladen und um Änderungen ergänzt in speicher.js).
import {
  berechne, standardWahl, variantenSchluessel, druckFaktor, preisProEinheit, abPreis, kleinauftragCent, berechneFrei, flaecheQm, wunschgroesse,
  formatCent, formatStueckpreis, formatMenge,
} from "./rechner.js";
import * as speicher from "./speicher.js";
import { zeigeEditor, sammle } from "./editor.js";

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// ---------- Android-App oder Web-App? ----------
// Die Android-App arbeitet lokal: Preise bearbeiten, Export/Import.
// Die Web-App (GitHub Pages) bekommt ihre Preisliste zentral über data/preisliste.json –
// dort sind alle Elemente mit class="nur-app" ausgeblendet und Geräte-Änderungen gelten nicht.
const IST_ANDROID_APP = window.Capacitor?.getPlatform?.() === "android";
if (!IST_ANDROID_APP) {
  document.querySelectorAll(".nur-app").forEach((el) => { el.hidden = true; });
  speicher.nurZentralePreisliste();
}

// ---------- Preisliste laden (vor allem anderen, alles Weitere braucht die Produkte) ----------
try {
  await speicher.ladePreisliste();
} catch (e) {
  document.querySelector("main").innerHTML =
    `<p class="meldung" style="padding: 24px">Die Preisliste konnte nicht geladen werden: ${esc(e.message)}</p>`;
  throw e;
}

// ---------- Vorlagen: was man über „+“ hinzufügen kann ----------
// Die Servicekopie erscheint als zwei Einträge mit fester Farbe.
// dropdowns: Aufpreis-Gruppen, die direkt im Posten als Auswahlliste stehen.
// verknuepfbar: benachbarte Posten können ihre Mengen für die Preisstaffel zusammenlegen.
// Weitere Produkte, deren Posten verknüpft werden können (Plakate: gemeinsamer Rabatt ab 5/10 Stück).
// Umschlag: alle Größen zählen gemeinsam für den Rabatt (Klarsichtfolie ist ein eigenes Produkt, nicht verknüpfbar).
const VERKNUEPFBARE_PRODUKTE = ["plakat", "umschlag"];
// Auswahl, die direkt als Auswahlliste (wie das Papiergewicht) im Posten steht
const AUSWAHLLISTEN = { umschlag: ["Größe"] };
const KOPIEN = [
  { titel: "Schwarzweiß-Kopie", produktId: "servicekopie", fest: { Farbe: "s/w" }, dropdowns: ["Papier"], verknuepfbar: true },
  { titel: "Farbkopie", produktId: "servicekopie", fest: { Farbe: "farbig" }, dropdowns: ["Papier"], verknuepfbar: true },
];

function vorlagen() {
  const kopien = KOPIEN.map((v) => ({ ...v, kategorie: speicher.produkt(v.produktId).kategorie }));
  const rest = speicher.alleProdukte()
    .filter((p) => !KOPIEN.some((v) => v.produktId === p.id))
    .map((p) => ({ titel: p.name, produktId: p.id, fest: {}, dropdowns: AUSWAHLLISTEN[p.id] ?? [], kategorie: p.kategorie }));
  return [...kopien, ...rest];
}

// ---------- Zustand ----------
let naechsteUid = 1;

function neuerPosten(vorlage, menge) {
  const p = speicher.produkt(vorlage.produktId);
  return {
    uid: naechsteUid++,
    titel: vorlage.titel,
    produktId: vorlage.produktId,
    fest: { ...vorlage.fest },
    dropdowns: [...(vorlage.dropdowns ?? [])],
    verknuepfbar: !!vorlage.verknuepfbar || VERKNUEPFBARE_PRODUKTE.includes(vorlage.produktId),
    link: null,       // uid des direkt folgenden Postens, mit dem dieser verknüpft ist
    wahl: { ...standardWahl(p), ...vorlage.fest },
    aktiv: [],
    menge,
    preis: 0,         // nur typ "frei": eingegebener Betrag bzw. Stückpreis in Euro
    wunsch: false,    // nur Produkte mit wunschgroesse: freie Größe statt Standardgröße
    breite: 0,        // Produkte mit masse oder Wunschgröße: Maße in cm
    hoehe: 0,
  };
}

// Standard: s/w- und Farbkopie, direkt verknüpft (gemeinsame Mengenstaffel)
function standardPosten() {
  const posten = KOPIEN.map((v) => neuerPosten(v, 0));
  for (let i = 0; i < posten.length - 1; i++) posten[i].link = posten[i + 1].uid;
  return posten;
}

const zustand = {
  posten: standardPosten(),
  offen: null,        // uid des Postens mit aufgeklappten Optionen
  kleinauftragAus: false, // Kleinauftragsgebühr manuell ausgeschaltet
  dropdownOffen: null,    // "uid:Gruppe" der gerade geöffneten Auswahlliste
  scharf: null,           // uid des Postens, dessen Mülleimer scharf ist (nächster Tipp löscht)
  editorProdukt: null,
};

const produktVon = (x) => speicher.produkt(x.produktId);
const feldText = (m) => String(m).replace(".", ","); // Mengenfeld: ohne Tausenderpunkt
const preisText = (euro) => (euro || 0).toFixed(2).replace(".", ","); // Preisfeld: „12,50“
// typ "frei": nur Betrag (AW) bzw. Menge × eingegebener Stückpreis (Sonderauftrag)
const istFrei = (p) => p.typ === "frei";
const nurBetrag = (p) => istFrei(p) && !p.mitMenge;
// m²-Produkte mit Eingabe der Maße: Menge ist dann die Anzahl (ganze Zahl)
const istMasse = (p) => !!p.masse;
const formatQm = (qm) => new Intl.NumberFormat("de-DE", { maximumFractionDigits: 3 }).format(qm);
const postenVon = (uid) => zustand.posten.find((x) => x.uid === Number(uid));

function faktorVon(p, wahl) {
  return p.mengenfaktor ? p.mengenfaktor.werte[wahl[p.mengenfaktor.name]] ?? 1 : 1;
}

// ---------- Verknüpfte Posten (gemeinsame Mengenstaffel) ----------
const verknuepfbar = (a, b) => !!(a && b && a.verknuepfbar && b.verknuepfbar && a.produktId === b.produktId);

/** Entfernt Verknüpfungen, deren Partner nicht mehr direkt darunter steht. */
function bereinigeLinks() {
  zustand.posten.forEach((x, i) => {
    const n = zustand.posten[i + 1];
    if (x.link != null && !(n && n.uid === x.link && verknuepfbar(x, n))) x.link = null;
  });
}

/** Alle Posten, die über Verknüpfungen mit x zusammenhängen (inkl. x). */
function gruppeVon(x) {
  const l = zustand.posten;
  let von = l.indexOf(x), bis = von;
  while (von > 0 && l[von - 1].link === l[von].uid) von--;
  while (bis < l.length - 1 && l[bis].link === l[bis + 1].uid) bis++;
  return l.slice(von, bis + 1);
}

/** Gemeinsame Menge der Gruppe in Abrechnungseinheiten (A3 = 2), oder undefined ohne Verknüpfung. */
function staffelMengeVon(x) {
  const g = gruppeVon(x);
  if (g.length < 2) return undefined;
  // gedruckte A4-Seiten (A3 = 2, beidseitig = 2) zählen für die gemeinsame Staffel
  return g.reduce((s, y) => s + (y.menge > 0 ? y.menge * druckFaktor(produktVon(y), y.wahl) : 0), 0);
}

/** Gemeinsame Stückzahl der Gruppe für den Rabatt pro Vorlage (z. B. Plakate), oder undefined. */
function rabattMengeVon(x) {
  const g = gruppeVon(x);
  if (g.length < 2) return undefined;
  return g.reduce((s, y) => s + (y.menge > 0 ? y.menge : 0), 0);
}

/** Kleinste sinnvolle Menge (für Preisanzeige bei Menge 0 und beim Hinzufügen). */
function startmenge(p, wahl) {
  if (istFrei(p) || istMasse(p)) return 1;
  if (p.typ === "paket") return p.pakete[0];
  return Math.max(1, Math.ceil(p.staffeln[0] / faktorVon(p, wahl)));
}

// ---------- Blätter öffnen/schließen (Zurück-Taste von Android/Browser funktioniert) ----------
const BLAETTER = ["#auswahl-blatt", "#editor", "#einstellungen", "#preisliste", "#verlauf"];
function oeffneBlatt(id) {
  // Nur das neue Blatt zeigen. Sonst entscheidet die Reihenfolge im HTML, welches oben
  // liegt – der Editor lag dadurch hinter den Einstellungen. Zurück zeigt per popstate
  // wieder das vorherige Blatt.
  BLAETTER.forEach((b) => ($(b).hidden = b !== id));
  $(id).hidden = false;
  $(id).scrollTop = 0;
  history.pushState({ blatt: id }, "");
}
window.addEventListener("popstate", () => {
  BLAETTER.forEach((b) => ($(b).hidden = true));
  const blatt = history.state?.blatt;
  if (blatt) $(blatt).hidden = false;
});
document.querySelectorAll("[data-schliessen]").forEach((b) => b.addEventListener("click", () => history.back()));

function meldung(el, text, gut = false) {
  el.textContent = text;
  el.classList.toggle("gut", gut);
  el.hidden = !text;
}

// Zweimal tippen statt Bestätigungsdialog
function sicherheitsklick(knopf, aktion) {
  const original = knopf.textContent;
  knopf.addEventListener("click", () => {
    if (knopf.dataset.scharf) {
      delete knopf.dataset.scharf;
      knopf.textContent = original;
      aktion();
    } else {
      knopf.dataset.scharf = "1";
      knopf.textContent = "Sicher?";
      setTimeout(() => { delete knopf.dataset.scharf; knopf.textContent = original; }, 3000);
    }
  });
}

// ---------- Postenliste ----------
function chipGruppe(titel, chips) {
  return `<div class="gruppe"><div class="gruppe-titel">${esc(titel)}</div><div class="chips">${chips}</div></div>`;
}

/** Namen der Aufpreise, die im Posten per Auswahlliste gesteuert werden. */
function dropdownAufpreise(x) {
  return (produktVon(x).aufpreise ?? []).filter((a) => x.dropdowns.includes(a.gruppe)).map((a) => a.name);
}

/** Kurzbeschreibung der Auswahl, z. B. „A4 · einseitig“ (ohne Feste und Auswahllisten) */
function variantenText(x) {
  const imDropdown = dropdownAufpreise(x);
  const wunschAuswahl = x.wunsch ? produktVon(x).wunschgroesse.auswahl : null;
  return [
    ...Object.entries(x.wahl).filter(([k]) => !(k in x.fest) && !x.dropdowns.includes(k)).map(([k, w]) => (k === wunschAuswahl ? "Wunschgröße" : w)),
    ...x.aktiv.filter((n) => !imDropdown.includes(n)),
  ].join(" · ");
}

// „80 g (Standard)“ → „80 g“
const standardText = (p, g) => (p.gruppen?.[g] ?? "ohne").replace(/\s*\(.*\)$/, "");

/** Aktuelle Werte der Auswahllisten (z. B. „120 g“) – stehen rechts neben dem Postennamen. */
function dropdownWerte(x) {
  return x.dropdowns.map((g) => dropdownDaten(x, g)).filter(Boolean)
    .map(({ eintraege, gewaehlt }) => eintraege.find(([w]) => w === gewaehlt)?.[1] ?? "");
}

/**
 * Inhalt einer Auswahlliste: entweder eine Auswahl des Produkts (z. B. Umschlag-Größe → x.wahl)
 * oder eine Aufpreis-Gruppe (z. B. Papiergewicht → x.aktiv, mit Standardoption „80 g“).
 * @returns { art: "auswahl" | "aufpreis", eintraege: [[wert, text]], gewaehlt } oder null
 */
function dropdownDaten(x, g) {
  const p = produktVon(x);
  const auswahl = (p.auswahl ?? []).find((a) => a.name === g);
  if (auswahl) return { art: "auswahl", eintraege: auswahl.werte.map((w) => [w, w]), gewaehlt: x.wahl[g] };
  const optionen = (p.aufpreise ?? []).filter((a) => a.gruppe === g);
  if (!optionen.length) return null;
  return {
    art: "aufpreis",
    eintraege: [["", standardText(p, g)], ...optionen.map((a) => [a.name, a.name])],
    gewaehlt: optionen.find((a) => x.aktiv.includes(a.name))?.name ?? "",
  };
}

/**
 * Auswahllisten (z. B. Papiergewicht) in den aufgeklappten Optionen.
 * Eigene Liste statt <select>: Das native Auswahlfenster von Android folgt nicht dem
 * Farbschema der App (blieb im Dark Mode hell).
 */
function dropdownsHtml(x) {
  return x.dropdowns.map((g) => {
    const daten = dropdownDaten(x, g);
    if (!daten) return "";
    const { eintraege, gewaehlt } = daten;
    const offen = zustand.dropdownOffen === `${x.uid}:${g}`;
    return `<div class="gruppe"><div class="gruppe-titel">${esc(g)}</div>
      <div class="dropdown${offen ? " offen" : ""}">
        <button class="dropdown-knopf" data-aktion="dropdown" data-dd-gruppe="${esc(g)}"
          aria-haspopup="listbox" aria-expanded="${offen}">
          <span>${esc(eintraege.find(([w]) => w === gewaehlt)[1])}</span><span class="pfeil">▾</span>
        </button>
        ${offen ? `<ul class="dropdown-liste" role="listbox" aria-label="${esc(g)}">${eintraege.map(([wert, text]) =>
          `<li><button role="option" aria-selected="${wert === gewaehlt}" class="${wert === gewaehlt ? "aktiv" : ""}"
            data-dd-gruppe="${esc(g)}" data-dd-wert="${esc(wert)}">${esc(text)}</button></li>`).join("")}</ul>` : ""}
      </div></div>`;
  }).join("");
}

/**
 * Geöffnete Auswahlliste so ausrichten, dass sie ganz sichtbar ist: passt sie unten nicht mehr
 * über die Gesamt-Leiste, klappt sie nach oben auf (und umgekehrt bei Layout „von unten“).
 */
function richteDropdownAus() {
  const dropdown = $(".dropdown.offen");
  const liste = dropdown?.querySelector(".dropdown-liste");
  if (!liste) return;
  const umgedreht = document.documentElement.dataset.layout === "unten";
  const knopf = dropdown.querySelector(".dropdown-knopf").getBoundingClientRect();
  const oben = umgedreht ? $(".kopf").offsetHeight + $(".gesamtleiste").offsetHeight : $(".kopf").offsetHeight;
  const unten = window.innerHeight - (umgedreht ? 0 : $(".gesamtleiste").offsetHeight);
  const platzUnten = unten - knopf.bottom, platzOben = knopf.top - oben;
  const hoehe = liste.scrollHeight + 8;
  // Richtung mit mehr Platz wählen, wenn die Standardrichtung nicht reicht
  const nachOben = umgedreht ? !(platzOben < hoehe && platzUnten > platzOben) : platzUnten < hoehe && platzOben > platzUnten;
  dropdown.classList.toggle("nach-oben", nachOben);
  dropdown.classList.toggle("nach-unten", !nachOben);
  liste.style.maxHeight = `${Math.max(120, (nachOben ? platzOben : platzUnten) - 12)}px`;
}

function optionenHtml(x) {
  const p = produktVon(x);
  const teile = [];
  if (p.hinweis) teile.push(`<p class="hinweis">${esc(p.hinweis)}</p>`);

  teile.push(dropdownsHtml(x));

  // Varianten (ohne die durch die Vorlage festgelegten)
  const gruppen = (p.auswahl ?? []).filter((a) => !(a.name in x.fest) && !x.dropdowns.includes(a.name)).map((a) => [a.name, a.werte]);
  if (p.mengenfaktor) gruppen.push([p.mengenfaktor.name, Object.keys(p.mengenfaktor.werte)]);
  teile.push(...gruppen.map(([name, werte]) => {
    const mitWunsch = p.wunschgroesse?.auswahl === name;
    return chipGruppe(name, werte.map((w) =>
      `<button class="chip${x.wahl[name] === w && !(mitWunsch && x.wunsch) ? " aktiv" : ""}" data-wahl="${esc(name)}" data-wert="${esc(w)}">${esc(w)}</button>`
    ).join("") + (mitWunsch
      ? `<button class="chip${x.wunsch ? " aktiv" : ""}" data-wunsch="1">✎ Wunschgröße</button>`
      : ""));
  }));

  // Aufpreise: Gruppen (eine Option) + einzelne Extras (an/aus)
  const aufpreise = p.aufpreise ?? [];
  const gruppenNamen = [...new Set(aufpreise.filter((a) => a.gruppe && !x.dropdowns.includes(a.gruppe)).map((a) => a.gruppe))];
  for (const g of gruppenNamen) {
    const optionen = aufpreise.filter((a) => a.gruppe === g);
    const keine = !optionen.some((a) => x.aktiv.includes(a.name));
    const standard = p.gruppen?.[g] ?? "ohne";
    teile.push(chipGruppe(g,
      `<button class="chip${keine ? " aktiv" : ""}" data-gruppe="${esc(g)}" data-aufpreis="">${esc(standard)}</button>` +
      optionen.map((a) => `<button class="chip${x.aktiv.includes(a.name) ? " aktiv" : ""}" data-gruppe="${esc(g)}" data-aufpreis="${esc(a.name)}">${esc(a.name)}</button>`).join("")));
  }
  const einzeln = aufpreise.filter((a) => !a.gruppe);
  if (einzeln.length) {
    teile.push(chipGruppe("Extras", einzeln.map((a) =>
      `<button class="chip umschalter${x.aktiv.includes(a.name) ? " aktiv" : ""}" data-aufpreis="${esc(a.name)}">${esc(a.name)}</button>`
    ).join("")));
  }

  teile.push(`<div class="optionen-aktionen">
    <button class="knopf-text gefahr" data-aktion="entfernen-direkt">Posten entfernen</button>
  </div>`);
  return teile.join("");
}

const MUELL_SVG = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"/></svg>`;
// „Scharfer“ Mülleimer: Deckel angehoben und schräg – nächster Tipp löscht
const MUELL_SCHARF_SVG = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 6.5 19 2.5M9 5.1 8.6 3.6l5.8-1.5.4 1.5M6 9l1 12h10l1-12M10 12.5v5M14 12.5v5"/></svg>`;
const LINK_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2"/></svg>`;

function postenHtml(x, i) {
  const p = produktVon(x);
  const offen = zustand.offen === x.uid;
  const varianten = variantenText(x);
  const vorher = zustand.posten[i - 1];
  const nachher = zustand.posten[i + 1];
  const klassen = [
    "posten",
    offen && "offen",
    x.link && "link-unten",
    vorher?.link === x.uid && "link-oben",
  ].filter(Boolean).join(" ");
  const linkKnopf = verknuepfbar(x, nachher)
    ? `<button class="verknuepfen${x.link ? " aktiv" : ""}" data-aktion="verknuepfen"
        aria-pressed="${!!x.link}" aria-label="${x.link ? "Verknüpfung lösen" : "Mit nächstem Posten verknüpfen (gemeinsame Mengenstaffel)"}">${LINK_SVG}</button>`
    : "";
  return `<li class="${klassen}" data-uid="${x.uid}">
    <div class="griff" aria-hidden="true">${GRIFF_SVG}</div>
    <div class="posten-inhalt">
    <div class="posten-kopf">
      <button class="posten-titel" data-aktion="optionen" aria-expanded="${offen}">
        <span class="titel-zeile"><span class="name">${esc(x.titel)}</span>${
          dropdownWerte(x).map((w) => `<span class="titel-wert">${esc(w)}</span>`).join("")}</span>
        ${varianten ? `<small>${esc(varianten)}</small>` : ""}
      </button>
      <span class="posten-summe"></span>
    </div>
    <div class="posten-menge">
      <button class="rund minus-knopf" data-aktion="minus" aria-label="weniger">−</button>
      ${nurBetrag(p) ? "" : `<input class="menge-feld" type="text" inputmode="${p.dezimal && !istMasse(p) ? "decimal" : "numeric"}"
        autocomplete="off" aria-label="${istMasse(p) ? "Anzahl" : "Menge"} ${esc(x.titel)}" value="${feldText(x.menge)}">
      <button class="rund" data-aktion="plus" aria-label="mehr">+</button>`}
      ${istFrei(p) ? `<label class="preis-eingabe">${p.mitMenge ? `<span class="mal">×</span>` : ""}
        <input class="preis-feld" type="text" inputmode="decimal" autocomplete="off" placeholder="0,00"
          aria-label="${p.mitMenge ? "Stückpreis" : "Betrag"} ${esc(x.titel)}" value="${x.preis ? preisText(x.preis) : ""}">
        <span class="waehrung">${p.mitMenge ? `€ / ${esc(p.einheit)}` : "€"}</span></label>` : ""}
      ${istMasse(p) || x.wunsch ? `<span class="masse-eingabe">
        <span class="mal">à</span>
        <input class="mass-feld" data-mass="breite" type="text" inputmode="decimal" autocomplete="off"
          placeholder="Breite" aria-label="Breite in cm" value="${x.breite ? feldText(x.breite) : ""}">
        <span class="mal">×</span>
        <input class="mass-feld" data-mass="hoehe" type="text" inputmode="decimal" autocomplete="off"
          placeholder="Höhe" aria-label="Höhe in cm" value="${x.hoehe ? feldText(x.hoehe) : ""}">
        <span class="waehrung">cm</span></span>` : ""}
    </div>
    <div class="einzelpreis"></div>
    <div class="unsicher-hinweis" hidden></div>
    ${offen ? `<div class="optionen">${optionenHtml(x)}</div>` : ""}
    </div>
    ${linkKnopf}
  </li>`;
}

function zeigeListe() {
  $("#liste").innerHTML = zustand.posten.length
    ? zustand.posten.map(postenHtml).join("")
    : `<li class="leer">Keine Posten. Mit + hinzufügen.</li>`;
  aktualisiereAlle();
}

/** Rechnet alle Posten neu (verknüpfte Posten beeinflussen sich gegenseitig). */
function aktualisiereAlle() {
  zustand.posten.forEach(aktualisiere);
  zeigeGesamt();
}

/**
 * Minus-Knopf mit drei Zuständen:
 *   minus    Menge > 0: „−“
 *   muell    Menge 0: Mülleimer – erster Tipp macht ihn „scharf“
 *   scharf   offener roter Mülleimer – zweiter Tipp löscht. Jeder Tipp woanders
 *            entschärft ihn wieder (siehe pointerdown-Listener weiter unten).
 */
function zeigeMinusKnopf(li, x) {
  const knopf = li.querySelector(".minus-knopf");
  // Reiner Betrag (AW) hat keine Menge: dort ist der Knopf immer ein Mülleimer
  const hatMinus = x.menge > 0 && !nurBetrag(produktVon(x));
  if (hatMinus && zustand.scharf === x.uid) zustand.scharf = null;
  const art = hatMinus ? "minus" : zustand.scharf === x.uid ? "scharf" : "muell";
  if (knopf.dataset.art === art) return;
  knopf.dataset.art = art;
  knopf.classList.toggle("loeschen", art !== "minus");
  knopf.classList.toggle("scharf", art === "scharf");
  knopf.dataset.aktion = art === "minus" ? "minus" : "entfernen";
  knopf.setAttribute("aria-label", { minus: "weniger", muell: "Posten löschen", scharf: "Nochmal tippen zum Löschen" }[art]);
  knopf.innerHTML = { minus: "−", muell: MUELL_SVG, scharf: MUELL_SCHARF_SVG }[art];
}

function entferne(x) {
  zustand.scharf = null;
  zustand.posten = zustand.posten.filter((y) => y !== x);
  zustand.offen = null;
  bereinigeLinks();
  zeigeListe();
}

/** Mülleimer entschärfen (falls einer scharf ist). */
function entschaerfe() {
  const uid = zustand.scharf;
  if (uid == null) return;
  zustand.scharf = null;
  if (uid === "verlauf") return zeigeVerlaufMuell(); // Mülleimer „Verlauf leeren“
  const li = $(`[data-uid="${uid}"]`);
  const x = postenVon(uid);
  if (li && x) zeigeMinusKnopf(li, x);
}

// „Empfindlich“: Jede Berührung, die nicht den scharfen Mülleimer trifft, entschärft ihn.
// Capture-Phase, damit es vor allen anderen Handlern passiert; auch Scrollen zählt.
document.addEventListener("pointerdown", (e) => {
  if (zustand.scharf != null && !e.target.closest(".minus-knopf.scharf")) entschaerfe();
}, true);

/** Rechnet einen Posten, schreibt Summe und Einzelpreis in seine Zeile und markiert unsichere Preise. */
function aktualisiere(x) {
  x.unsicher = null; // Grund, falls der Preis nachgerechnet werden sollte
  aktualisiereZeile(x);
  markiereUnsicher(x);
}

function aktualisiereZeile(x) {
  const li = $(`[data-uid="${x.uid}"]`);
  if (!li) return;
  const p = produktVon(x);
  const einheit = esc(p.einheit);
  const summeEl = li.querySelector(".posten-summe");
  const einzelEl = li.querySelector(".einzelpreis");
  einzelEl.classList.remove("fehler");
  x.summeCent = 0;
  zeigeMinusKnopf(li, x);

  if (istFrei(p)) {
    // eingegebener Betrag bzw. Menge × eingegebener Stückpreis
    x.summeCent = berechneFrei(nurBetrag(p) ? 1 : x.menge, x.preis);
    summeEl.textContent = formatCent(x.summeCent);
    einzelEl.textContent = "";
    return;
  }

  if (x.wunsch) {
    // Wunschgröße (Leinwand): Stückpreis per Fläche interpoliert, Anzahl × Stückpreis
    const w = wunschgroesse(p, x.breite, x.hoehe);
    if (!w.ok) {
      summeEl.textContent = formatCent(0);
      einzelEl.textContent = w.fehler;
      einzelEl.classList.toggle("fehler", x.breite > 0 && x.hoehe > 0);
      return;
    }
    x.summeCent = berechneFrei(x.menge, w.stueckpreis);
    summeEl.textContent = formatCent(x.summeCent);
    einzelEl.textContent = `${w.breite}×${w.hoehe} cm · ${formatStueckpreis(w.stueckpreis)} / ${p.einheit}`;
    // Entspricht die Wunschgröße einer Standardgröße, ist es der Listenpreis – sonst interpoliert
    const werte = p.auswahl.find((a) => a.name === p.wunschgroesse.auswahl)?.werte ?? [];
    const standard = werte.includes(`${w.breite}×${w.hoehe} cm`) || werte.includes(`${w.hoehe}×${w.breite} cm`);
    if (!standard) x.unsicher = "Wunschgröße: Preis aus der Fläche hergeleitet – bitte nachrechnen";
    return;
  }

  const staffelMenge = staffelMengeVon(x);
  const rabattMenge = rabattMengeVon(x);
  // Kopien: gemeinsame Mengenstaffel; Plakate (feste Stückpreise): gemeinsamer Rabatt
  const gemeinsam = staffelMenge == null ? ""
    : p.rabatt?.length ? ` · Rabatt gemeinsam: ${formatMenge(rabattMenge)} ${esc(p.einheit)}`
    : ` · Staffel gemeinsam: ${formatMenge(staffelMenge)}`;

  // m²-Produkte: menge = Anzahl, gerechnet wird mit Anzahl × Fläche aus den Maßen
  const qmJe = istMasse(p) ? flaecheQm(x.breite, x.hoehe) : 0;
  const rechenMenge = istMasse(p) ? Math.round(x.menge * qmJe * 1e6) / 1e6 : x.menge;

  if (!(rechenMenge > 0)) {
    const e = preisProEinheit(p, startmenge(p, x.wahl), x.wahl, x.aktiv, { staffelMenge, rabattMenge });
    summeEl.textContent = formatCent(0);
    const hinweis = istMasse(p) && x.menge > 0 ? "Maße eingeben · " : "";
    einzelEl.innerHTML = e == null ? "" : `${hinweis}${formatStueckpreis(e)} / ${einheit}${gemeinsam}`;
    const r0 = berechne(p, startmenge(p, x.wahl), x.wahl, x.aktiv, { kleinauftrag: false });
    if (r0.ok && r0.unsicher) x.unsicher = unsicherText(p, x.wahl);
    return;
  }

  // Kleinauftragsgebühr wird einmal pro Auftrag berechnet (oben angeheftet), nicht pro Posten
  const r = berechne(p, rechenMenge, x.wahl, x.aktiv, { staffelMenge, rabattMenge, kleinauftrag: false });
  if (!r.ok) {
    summeEl.textContent = "–";
    einzelEl.textContent = r.fehler;
    einzelEl.classList.add("fehler");
    return;
  }

  x.summeCent = r.summeCent;
  summeEl.textContent = formatCent(r.summeCent);
  const e = preisProEinheit(p, rechenMenge, x.wahl, x.aktiv, { staffelMenge, rabattMenge });
  const teile = [];
  if (istMasse(p)) teile.push(`${formatMenge(x.menge)} × ${formatQm(qmJe)} m² = ${formatQm(rechenMenge)} m²`);
  if (p.typ === "paket") {
    const paket = p.pakete[r.stufe];
    teile.push(r.abrechnungsMenge !== r.menge ? `Mindestmenge: Paket ${paket} ${einheit}`
      : paket === r.menge ? `Paket ${paket} ${einheit}`
      : `Preis wie ${paket} ${einheit}`);
  }
  // A3 und/oder beidseitig: gedruckte A4-Seiten zeigen; Preis gilt dann je Blatt (inkl. aller Seiten)
  const df = p.typ === "paket" ? 1 : druckFaktor(p, x.wahl);
  if (df !== 1) teile.push(`${formatMenge(r.abrechnungsMenge)} A4-Druckseiten à ${formatStueckpreis(r.stueckpreis)}`);
  if (e != null) teile.push(`${formatStueckpreis(e)} / ${df !== 1 ? "Blatt" : einheit}`);
  einzelEl.innerHTML = teile.join(" · ") + gemeinsam;
  if (r.unsicher) x.unsicher = unsicherText(p, x.wahl);
  else if (r.hochgerechnet) x.unsicher = `Über ${formatMenge(p.pakete.at(-1))} ${p.einheit} hochgerechnet – bitte nachrechnen`;
}

/** Hinweistext für einen unsicheren Listenpreis – mit Grund aus unsichere-preise.json. */
function unsicherText(p, wahl) {
  const grund = p.unsicherGrund?.[Array.isArray(p.preise) ? "" : variantenSchluessel(p, wahl)];
  return `${grund ?? "Unsicherer Preis"} – bitte nachrechnen`;
}

/** Unsichere Preise: orange gewellt unterstrichen (Summe und Stückpreis) plus kurzer Grund. */
function markiereUnsicher(x) {
  const li = $(`[data-uid="${x.uid}"]`);
  if (!li) return;
  const unsicher = !!x.unsicher;
  li.querySelector(".posten-summe").classList.toggle("unsicher", unsicher && x.summeCent > 0);
  li.querySelector(".einzelpreis").classList.toggle("unsicher", unsicher);
  const grund = li.querySelector(".unsicher-hinweis");
  grund.hidden = !unsicher;
  grund.textContent = unsicher ? `⚠ ${x.unsicher}` : "";
}

/** Regel für die Kleinauftragsgebühr ({ unter, gebuehr }) – vom ersten Posten, dessen Produkt eine hat. */
function kleinauftragRegel() {
  for (const x of zustand.posten) {
    const regel = produktVon(x).kleinauftrag;
    if (regel) return regel;
  }
  return null;
}

function zeigeGesamt() {
  const summe = zustand.posten.reduce((s, x) => s + (x.summeCent ?? 0), 0);
  const gebuehr = zeigeKleinauftrag(summe);
  zustand.gesamtCent = summe + gebuehr;
  $("#gesamt").textContent = formatCent(zustand.gesamtCent);
  // Gesamtsumme enthält mindestens einen unsicheren Preis
  $("#gesamt").classList.toggle("unsicher", zustand.posten.some((x) => x.unsicher && x.summeCent > 0));
}

// Anzeigename der Kleinauftragsgebühr (in preisliste.json heißt sie „kleinauftrag“)
const KLEINAUFTRAG_NAME = "Whatsapp & Email Gebühr";

/** Angehefteter Eintrag „Whatsapp & Email Gebühr“. Gibt die tatsächlich berechnete Gebühr in Cent zurück. */
function zeigeKleinauftrag(summe) {
  const el = $("#kleinauftrag");
  const regel = kleinauftragRegel();
  el.hidden = !regel;
  if (!regel) return 0;

  const cent = kleinauftragCent(summe, regel);
  const faellig = cent > 0;
  const aus = zustand.kleinauftragAus;
  const an = faellig && !aus;
  const grenze = formatCent(Math.round(regel.unter * 100));
  const status = aus ? "manuell ausgeschaltet"
    : faellig ? `Auftrag unter ${grenze}`
    : `fällt unter ${grenze} automatisch an`;

  el.classList.toggle("an", an);
  el.innerHTML = `
    <div class="ka-text"><span>${esc(KLEINAUFTRAG_NAME)}</span><small>${esc(status)}</small></div>
    <span class="ka-betrag">${formatCent(an ? cent : 0)}</span>
    <button class="schalter" role="switch" aria-checked="${an}" aria-label="${esc(KLEINAUFTRAG_NAME)}"
      ${!faellig && !aus ? "disabled" : ""}></button>`;
  return an ? cent : 0;
}

// Schalter: schaltet die Gebühr manuell aus bzw. zurück auf automatisch
$("#kleinauftrag").addEventListener("click", (e) => {
  if (!e.target.closest(".schalter")) return;
  zustand.kleinauftragAus = !zustand.kleinauftragAus;
  zeigeGesamt();
});

function setzeMenge(x, menge) {
  const p = produktVon(x);
  x.menge = Math.max(0, p.dezimal && !istMasse(p) ? Math.round(menge * 100) / 100 : Math.round(menge));
  const feld = $(`[data-uid="${x.uid}"] .menge-feld`);
  if (feld) feld.value = feldText(x.menge);
  aktualisiereAlle();
}

function schritt(x, richtung) {
  const p = produktVon(x);
  if (p.typ === "paket") {
    // Bei Paketen springen + / − von Paketgröße zu Paketgröße
    const naechste = richtung > 0
      ? p.pakete.find((m) => m > x.menge) ?? p.pakete.at(-1)
      : [...p.pakete].reverse().find((m) => m < x.menge) ?? 0;
    setzeMenge(x, naechste);
  } else {
    setzeMenge(x, (x.menge || 0) + richtung);
  }
}

const leseZahl = (text) => {
  const n = Number(String(text).trim().replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

$("#liste").addEventListener("input", (e) => {
  const feld = e.target;
  if (!feld.matches(".menge-feld, .preis-feld, .mass-feld")) return;
  const x = postenVon(feld.closest("[data-uid]").dataset.uid);
  if (feld.matches(".preis-feld")) x.preis = Math.max(0, leseZahl(feld.value));
  else if (feld.matches(".mass-feld")) x[feld.dataset.mass] = Math.max(0, leseZahl(feld.value));
  else x.menge = leseZahl(feld.value);
  aktualisiereAlle();
});

// Geöffnete Auswahlliste schließen, wenn irgendwo anders hingetippt wird
document.addEventListener("click", (e) => {
  if (zustand.dropdownOffen && !e.target.closest(".dropdown")) {
    zustand.dropdownOffen = null;
    zeigeListe();
  }
});

$("#liste").addEventListener("focusin", (e) => {
  if (e.target.matches(".menge-feld, .preis-feld, .mass-feld")) e.target.select();
});

$("#liste").addEventListener("focusout", (e) => {
  if (!e.target.matches(".menge-feld, .preis-feld, .mass-feld")) return;
  const x = postenVon(e.target.closest("[data-uid]")?.dataset.uid);
  if (!x) return;
  if (e.target.matches(".preis-feld")) e.target.value = x.preis ? preisText(x.preis) : "";
  else if (e.target.matches(".mass-feld")) {
    const m = e.target.dataset.mass;
    if (x.wunsch && x[m] > 0) {
      // Wunschgröße: auf volle Schritte (10 cm) aufrunden und so anzeigen
      const schritt = produktVon(x).wunschgroesse.schritt ?? 10;
      x[m] = Math.ceil(x[m] / schritt) * schritt;
      aktualisiereAlle();
    }
    e.target.value = x[m] ? feldText(x[m]) : "";
  }
  else e.target.value = feldText(x.menge || 0);
});

$("#liste").addEventListener("click", (e) => {
  const ziel = e.target.closest("button");
  const li = e.target.closest("[data-uid]");
  if (!ziel || !li) return;
  const x = postenVon(li.dataset.uid);
  const p = produktVon(x);
  const d = ziel.dataset;

  switch (d.aktion) {
    case "plus": return schritt(x, 1);
    case "minus": return schritt(x, -1);
    case "optionen":
      zustand.offen = zustand.offen === x.uid ? null : x.uid;
      return zeigeListe();
    case "dropdown": {
      const schluessel = `${x.uid}:${d.ddGruppe}`;
      zustand.dropdownOffen = zustand.dropdownOffen === schluessel ? null : schluessel;
      zeigeListe();
      richteDropdownAus();
      return;
    }
    case "entfernen":
      if (zustand.scharf !== x.uid) {
        // erster Tipp: nur scharf machen
        zustand.scharf = x.uid;
        return zeigeMinusKnopf(li, x);
      }
      return entferne(x);
    case "entfernen-direkt":
      // „Posten entfernen“ in den Optionen: eindeutig beschriftet, löscht sofort
      // (vorher lief er in die Mülleimer-Sicherung und wurde nie ausgeführt)
      return entferne(x);
    case "verknuepfen": {
      const n = zustand.posten[zustand.posten.indexOf(x) + 1];
      x.link = x.link ? null : n?.uid ?? null;
      bereinigeLinks();
      return zeigeListe();
    }
  }

  if (d.ddWert !== undefined) {
    // Eintrag in einer Auswahlliste gewählt: Variante (z. B. Umschlag-Größe) oder Aufpreis (Papier)
    if (dropdownDaten(x, d.ddGruppe)?.art === "auswahl") {
      x.wahl[d.ddGruppe] = d.ddWert;
    } else {
      const gruppe = (p.aufpreise ?? []).filter((a) => a.gruppe === d.ddGruppe).map((a) => a.name);
      x.aktiv = x.aktiv.filter((n) => !gruppe.includes(n));
      if (d.ddWert) x.aktiv.push(d.ddWert);
    }
    zustand.dropdownOffen = null;
  } else if (d.wunsch) {
    x.wunsch = true;
  } else if (d.wahl) {
    x.wahl[d.wahl] = d.wert;
    if (p.wunschgroesse?.auswahl === d.wahl) x.wunsch = false; // Standardgröße gewählt
  } else if (d.aufpreis !== undefined) {
    if (d.gruppe !== undefined) {
      // Gruppe: genau eine Option (oder Standard)
      const gruppe = (p.aufpreise ?? []).filter((a) => a.gruppe === d.gruppe).map((a) => a.name);
      x.aktiv = x.aktiv.filter((n) => !gruppe.includes(n));
      if (d.aufpreis) x.aktiv.push(d.aufpreis);
    } else {
      x.aktiv = x.aktiv.includes(d.aufpreis)
        ? x.aktiv.filter((n) => n !== d.aufpreis)
        : [...x.aktiv, d.aufpreis];
    }
  } else return;
  zeigeListe();
});

// ---------- Reihenfolge per Griff ändern (Zeiger-Events, funktioniert mit Touch) ----------
const GRIFF_SVG = `<svg viewBox="0 0 10 16" width="10" height="16" fill="currentColor">${
  [2, 8, 14].map((y) => `<circle cx="2" cy="${y}" r="1.6"/><circle cx="8" cy="${y}" r="1.6"/>`).join("")}</svg>`;

let zug = null; // laufender Verschiebevorgang

const dokTop = (el) => el.getBoundingClientRect().top + window.scrollY;
const mitte = (el) => dokTop(el) + el.offsetHeight / 2;

$("#liste").addEventListener("pointerdown", (e) => {
  const griff = e.target.closest(".griff");
  if (!griff || zug) return;
  e.preventDefault();
  const li = griff.closest("[data-uid]");
  griff.setPointerCapture(e.pointerId);
  document.activeElement?.blur();
  zug = { li, griff, zeigerY: e.clientY, abstand: e.clientY + window.scrollY - dokTop(li) };
  li.classList.add("zieht");
  requestAnimationFrame(ziehen);
});

function ziehen() {
  if (!zug) return;
  const { li } = zug;

  // Layout „von unten“: Liste ist per CSS umgedreht (erster Posten unten), Kopf + Summe oben
  const umgedreht = document.documentElement.dataset.layout === "unten";

  // Automatisch scrollen, wenn der Finger an den Rand kommt (feste Leisten oben/unten beachten)
  const leisteOben = $(".kopf").offsetHeight + (umgedreht ? $(".gesamtleiste").offsetHeight : 0);
  const leisteUnten = umgedreht ? 0 : $(".gesamtleiste").offsetHeight;
  if (zug.zeigerY < leisteOben + 40) window.scrollBy(0, -8);
  else if (zug.zeigerY > window.innerHeight - leisteUnten - 40) window.scrollBy(0, 8);

  li.style.transform = "";
  const ziel = zug.zeigerY + window.scrollY - zug.abstand; // gewünschte Oberkante
  const zielMitte = ziel + li.offsetHeight / 2;
  // Nachbarn so, wie man sie sieht – bei umgedrehter Liste ist der DOM-Vorgänger unten
  const drunter = (el) => (umgedreht ? el.previousElementSibling : el.nextElementSibling);
  const drueber = (el) => (umgedreht ? el.nextElementSibling : el.previousElementSibling);
  let nachbar;
  while ((nachbar = drunter(li)) && zielMitte > mitte(nachbar)) umgedreht ? nachbar.before(li) : nachbar.after(li);
  while ((nachbar = drueber(li)) && zielMitte < mitte(nachbar)) umgedreht ? nachbar.after(li) : nachbar.before(li);
  li.style.transform = `translateY(${ziel - dokTop(li)}px)`;

  requestAnimationFrame(ziehen);
}

$("#liste").addEventListener("pointermove", (e) => {
  if (zug) zug.zeigerY = e.clientY;
});

function ziehenEnde() {
  if (!zug) return;
  zug.li.style.transform = "";
  zug.li.classList.remove("zieht");
  zug = null;
  const reihenfolge = [...$("#liste").querySelectorAll("[data-uid]")].map((li) => Number(li.dataset.uid));
  zustand.posten.sort((a, b) => reihenfolge.indexOf(a.uid) - reihenfolge.indexOf(b.uid));
  bereinigeLinks(); // auseinandergezogene Posten verlieren ihre Verknüpfung
  zeigeListe();
}
$("#liste").addEventListener("pointerup", ziehenEnde);
$("#liste").addEventListener("pointercancel", ziehenEnde);

// ---------- Posten hinzufügen ----------
/** Stammt der „ab“-Preis nur aus unsicheren Preisen (z. B. Platzhalter)? */
function abUnsicher(p, ab) {
  if (ab == null || !p.unsicher || !p.preise) return false;
  const zeilen = Array.isArray(p.preise) ? [["", p.preise]] : Object.entries(p.preise);
  let sicher = false, unsicher = false;
  for (const [schl, reihe] of zeilen) {
    reihe.forEach((w, i) => {
      if (w !== ab) return;
      const marke = p.unsicher[schl];
      if (marke === true || (Array.isArray(marke) && marke.includes(i))) unsicher = true;
      else sicher = true;
    });
  }
  return unsicher && !sicher;
}

function zeigeVorlagen() {
  const liste = vorlagen();
  const kategorien = [...new Set(liste.map((v) => v.kategorie))];
  $("#vorlagen").innerHTML = kategorien.map((k) => `<h3>${esc(k)}</h3><ul class="liste">${
    liste.map((v, i) => [v, i]).filter(([v]) => v.kategorie === k).map(([v, i]) => {
      const p = speicher.produkt(v.produktId);
      const ab = v.fest && Object.keys(v.fest).length
        ? preisProEinheit(p, startmenge(p, { ...standardWahl(p), ...v.fest }), { ...standardWahl(p), ...v.fest })
        : abPreis(p);
      const preis = ab == null ? "" : p.typ === "paket"
        ? `ab ${formatCent(Math.round(ab * 100))}`
        : `ab ${formatStueckpreis(ab)} / ${esc(p.einheit)}`;
      return `<li><button class="zeile" data-vorlage="${i}">
        <span>${esc(v.titel)}</span><span class="ab${abUnsicher(p, ab) ? " unsicher" : ""}">${preis}</span>
      </button></li>`;
    }).join("")
  }</ul>`).join("");
}

$("#posten-plus").addEventListener("click", () => {
  zeigeVorlagen();
  oeffneBlatt("#auswahl-blatt");
});

$("#vorlagen").addEventListener("click", (e) => {
  const i = e.target.closest("[data-vorlage]")?.dataset.vorlage;
  if (i === undefined) return;
  const v = vorlagen()[Number(i)];
  const p = speicher.produkt(v.produktId);
  const x = neuerPosten(v, 0);
  x.menge = startmenge(p, x.wahl);
  zustand.posten.push(x);
  zustand.offen = null;
  history.back();
  zeigeListe();
  $(`[data-uid="${x.uid}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
});

sicherheitsklick($("#neu"), () => {
  sichereInVerlauf(); // aktuelle Liste geht in den Verlauf (außer sie ist noch die Startliste)
  zustand.posten = standardPosten();
  zustand.offen = null;
  zustand.kleinauftragAus = false;
  zeigeListe();
  window.scrollTo(0, 0);
});

// ---------- Verlauf gelöschter Listen ----------
// Beim Reset (und beim Wiederherstellen) wird die aktuelle Liste als Schnappschuss gespeichert,
// sofern sie nicht der unveränderten Startliste entspricht. Neueste zuerst, im Gerät gespeichert.
const VERLAUF_SCHLUESSEL = "verlauf-v1";
const VERLAUF_MAX = 50;

function ladeVerlauf() {
  try { return JSON.parse(localStorage.getItem(VERLAUF_SCHLUESSEL)) ?? []; } catch { return []; }
}
function speichereVerlauf(liste) {
  try { localStorage.setItem(VERLAUF_SCHLUESSEL, JSON.stringify(liste.slice(0, VERLAUF_MAX))); } catch { /* egal */ }
}

/** Posten ohne uid; Verknüpfung als „mit dem nächsten verknüpft“ (ja/nein). */
function schnappschuss(posten) {
  return posten.map((x, i) => ({
    titel: x.titel, produktId: x.produktId, fest: x.fest, dropdowns: x.dropdowns, verknuepfbar: x.verknuepfbar,
    wahl: x.wahl, aktiv: x.aktiv, menge: x.menge, preis: x.preis, wunsch: x.wunsch, breite: x.breite, hoehe: x.hoehe,
    verknuepft: x.link != null && x.link === posten[i + 1]?.uid,
  }));
}

const istStartliste = () =>
  JSON.stringify(schnappschuss(zustand.posten)) === JSON.stringify(schnappschuss(standardPosten()))
  && !zustand.kleinauftragAus;

function sichereInVerlauf() {
  if (istStartliste()) return;
  const verlauf = ladeVerlauf();
  verlauf.unshift({
    zeit: new Date().toISOString(),
    gesamtCent: zustand.gesamtCent ?? 0,
    kleinauftragAus: zustand.kleinauftragAus,
    posten: schnappschuss(zustand.posten),
  });
  speichereVerlauf(verlauf);
}

function stelleWiederHer(index) {
  const verlauf = ladeVerlauf();
  const eintrag = verlauf[index];
  if (!eintrag) return;
  verlauf.splice(index, 1);
  speichereVerlauf(verlauf);
  sichereInVerlauf(); // aktuelle Liste in den Verlauf (außer Startliste)

  // Posten mit neuen uids anlegen; Produkte, die es nicht mehr gibt, überspringen
  const posten = eintrag.posten
    .filter((s) => speicher.produkt(s.produktId))
    .map((s) => ({ ...JSON.parse(JSON.stringify(s)), uid: naechsteUid++, link: null }));
  posten.forEach((x, i) => {
    if (x.verknuepft && posten[i + 1]) x.link = posten[i + 1].uid;
    delete x.verknuepft;
  });
  zustand.posten = posten;
  zustand.kleinauftragAus = !!eintrag.kleinauftragAus;
  zustand.offen = null;
  zustand.scharf = null;
  bereinigeLinks();
  zeigeListe();
  history.back();
  window.scrollTo(0, 0);
}

const zeitFormat = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" });

function postenKurz(s) {
  const p = speicher.produkt(s.produktId);
  if (!p) return null;
  if (nurBetrag(p)) return s.preis > 0 ? `${s.titel} ${formatCent(Math.round(s.preis * 100))}` : null;
  if (!(s.menge > 0)) return null;
  const masse = (istMasse(p) || s.wunsch) && s.breite && s.hoehe ? ` (${formatMenge(s.breite)}×${formatMenge(s.hoehe)} cm)` : "";
  return `${formatMenge(s.menge)}× ${s.titel}${masse}`;
}

function zeigeVerlauf() {
  const verlauf = ladeVerlauf();
  $("#verlauf-liste").innerHTML = verlauf.length
    ? verlauf.map((e, i) => {
        const teile = e.posten.map(postenKurz).filter(Boolean);
        return `<li><button class="zeile verlauf-eintrag" data-verlauf="${i}">
          <span><span class="verlauf-zeit">${esc(zeitFormat.format(new Date(e.zeit)))}</span>
            <small>${esc(teile.length ? teile.join(" · ") : "ohne Mengen")}</small></span>
          <span class="verlauf-rechts"><strong>${formatCent(e.gesamtCent ?? 0)}</strong>
            <small>↺ wiederherstellen</small></span>
        </button></li>`;
      }).join("")
    : `<li class="leer">Noch keine gelöschten Listen.</li>`;
  zeigeVerlaufMuell();
}

/** Mülleimer „Verlauf leeren“: gleiche Mechanik wie bei den Posten (erster Tipp scharf, zweiter löscht). */
function zeigeVerlaufMuell() {
  const knopf = $("#verlauf-leeren");
  const scharf = zustand.scharf === "verlauf";
  knopf.classList.toggle("scharf", scharf);
  knopf.innerHTML = scharf ? MUELL_SCHARF_SVG : MUELL_SVG;
  knopf.setAttribute("aria-label", scharf ? "Nochmal tippen: Verlauf leeren" : "Verlauf leeren");
  knopf.disabled = ladeVerlauf().length === 0;
}

$("#verlauf-oeffnen").addEventListener("click", () => {
  zustand.scharf = null;
  zeigeVerlauf();
  oeffneBlatt("#verlauf");
});

$("#verlauf-leeren").addEventListener("click", () => {
  if (zustand.scharf !== "verlauf") {
    zustand.scharf = "verlauf"; // erster Tipp: nur scharf machen
    return zeigeVerlaufMuell();
  }
  zustand.scharf = null;
  speichereVerlauf([]);
  zeigeVerlauf();
});

$("#verlauf-liste").addEventListener("click", (e) => {
  const i = e.target.closest("[data-verlauf]")?.dataset.verlauf;
  if (i !== undefined) stelleWiederHer(Number(i));
});

// ---------- Preis-Editor ----------
function oeffneEditor(produktId) {
  const p = speicher.produkt(produktId);
  zustand.editorProdukt = p;
  $("#editor-titel").textContent = p.name;
  zeigeEditor($("#editor-inhalt"), p);
  $("#editor-reset").hidden = !speicher.istGeaendert(p.id);
  meldung($("#editor-meldung"), "");
  oeffneBlatt("#editor");
}

$("#editor-speichern").addEventListener("click", () => {
  try {
    const neu = sammle($("#editor-inhalt"), zustand.editorProdukt);
    if (!speicher.speichereProdukt(neu)) throw new Error("Speichern auf dem Gerät nicht möglich.");
    nachPreisaenderung();
    history.back();
  } catch (e) {
    meldung($("#editor-meldung"), e.message);
  }
});

sicherheitsklick($("#editor-reset"), () => {
  speicher.zuruecksetzen(zustand.editorProdukt.id);
  nachPreisaenderung();
  history.back();
});

function nachPreisaenderung() {
  zeigeListe();
  zeigePreisliste();
  zeigeEinstellungsstatus();
}

// ---------- Preisliste bearbeiten (Einstellungen → Preisliste) ----------
// Einziger Weg, Preise zu ändern. Listet alle Produkte nach Kategorie; Tipp öffnet den Editor.
function zeigePreisliste() {
  const produkte = speicher.alleProdukte().filter((p) => !istFrei(p)); // „frei“ hat keine Preise
  const kategorien = [...new Set(produkte.map((p) => p.kategorie))];
  $("#preisliste-inhalt").innerHTML = kategorien.map((k) => `<h3>${esc(k)}</h3><ul class="liste">${
    produkte.filter((p) => p.kategorie === k).map((p) => {
      const ab = abPreis(p);
      const preis = ab == null ? "" : p.typ === "paket"
        ? `ab ${formatCent(Math.round(ab * 100))}`
        : `ab ${formatStueckpreis(ab)} / ${esc(p.einheit)}`;
      const mark = speicher.istGeaendert(p.id) ? `<span class="badge">geändert</span>` : "";
      return `<li><button class="zeile" data-produkt="${esc(p.id)}">
        <span>${esc(p.name)}${mark}</span><span class="ab">${preis} ›</span>
      </button></li>`;
    }).join("")
  }</ul>`).join("");
}

$("#preisliste-oeffnen").addEventListener("click", () => {
  zeigePreisliste();
  oeffneBlatt("#preisliste");
});

$("#preisliste-inhalt").addEventListener("click", (e) => {
  const id = e.target.closest("[data-produkt]")?.dataset.produkt;
  if (id) oeffneEditor(id);
});

// ---------- Einstellungen ----------
function zeigeEinstellungsstatus() {
  const n = speicher.anzahlGeaendert();
  $("#einstellungen-status").textContent = n
    ? `${n} Produkt${n > 1 ? "e" : ""} mit geänderten Preisen auf diesem Gerät.`
    : `Alle Preise entsprechen der Preisliste (Stand ${speicher.stand()}).`;
}

function zeigeDarstellung() {
  const d = window.darstellung.lade();
  document.querySelectorAll("#thema-wahl [data-thema]").forEach((b) => {
    const an = b.dataset.thema === d.thema;
    b.classList.toggle("aktiv", an);
    b.setAttribute("aria-checked", an);
  });
  $("#kontrast-wahl").classList.toggle("aktiv", d.kontrast);
  $("#kontrast-wahl").setAttribute("aria-checked", d.kontrast);
  // Hervorhebungsfarbe: nur bei hohem Kontrast sichtbar
  $("#hc-farbe").hidden = !d.kontrast;
  // Im hellen Schema sind die Umrisse schwarz statt weiß – Name und Farbpunkt passen sich an
  const hell = document.documentElement.dataset.thema === "hell";
  const weiss = $("#hc-farbe-wahl [data-hc-farbe='weiss']");
  weiss.querySelector(".hc-name").textContent = hell ? "Schwarz" : "Weiß";
  weiss.querySelector(".hc-punkt").style.setProperty("--farbe", hell ? "#000000" : "#ffffff");
  $("#hc-farbe .hinweis").textContent = hell
    ? "Im hellen Schema sind die Umrisse immer schwarz. Gelb ist nur in Dunkel und AMOLED wählbar – deine Wahl bleibt dafür gespeichert."
    : "Gilt für Dunkel und AMOLED. Im hellen Schema werden die Umrisse schwarz.";
  document.querySelectorAll("#hc-farbe-wahl [data-hc-farbe]").forEach((b) => {
    // Im hellen Schema: Gelb ausgegraut, „Schwarz“ als aktiv angezeigt. Die gespeicherte Wahl
    // (z. B. Gelb) bleibt unverändert und gilt wieder, sobald ein dunkles Schema aktiv ist.
    const an = hell ? b.dataset.hcFarbe === "weiss" : b.dataset.hcFarbe === d.hcFarbe;
    b.disabled = hell && b.dataset.hcFarbe !== "weiss";
    b.classList.toggle("aktiv", an);
    b.setAttribute("aria-checked", an);
  });
  document.querySelectorAll("#layout-wahl [data-layout]").forEach((b) => {
    const an = b.dataset.layout === d.layout;
    b.classList.toggle("aktiv", an);
    b.setAttribute("aria-checked", an);
  });
  zeigeAkzent();
}

$("#hc-farbe-wahl").addEventListener("click", (e) => {
  const hcFarbe = e.target.closest("[data-hc-farbe]")?.dataset.hcFarbe;
  if (!hcFarbe) return;
  // Im hellen Schema gibt es nur Schwarz – nichts speichern, damit z. B. Gelb für dunkel erhalten bleibt
  if (document.documentElement.dataset.thema === "hell") return;
  window.darstellung.setze({ hcFarbe });
  zeigeDarstellung();
});

// ---------- Anordnung der Liste (von oben / von unten) ----------
$("#layout-wahl").addEventListener("click", (e) => {
  const layout = e.target.closest(".thema-knopf")?.dataset.layout; // nicht <html data-layout> treffen
  if (!layout) return;
  window.darstellung.setze({ layout });
  zeigeDarstellung();
});

// ---------- Akzentfarbe ----------
function zeigeAkzent() {
  const { FARBEN, lade, akzentHex } = window.darstellung;
  const d = lade();
  const dunkel = document.documentElement.dataset.thema !== "hell";
  $("#akzent-wahl").innerHTML = Object.entries(FARBEN).map(([key, f]) => {
    const an = d.akzent === key;
    return `<button class="akzent-knopf${an ? " aktiv" : ""}" data-akzent="${key}" role="radio"
      aria-checked="${an}" aria-label="${esc(f.name)}" title="${esc(f.name)}"
      style="--farbe: ${dunkel ? f.dunkel : f.hell}"></button>`;
  }).join("");
  const eigene = !(d.akzent in FARBEN);
  const hex = akzentHex();
  $(".akzent-picker").classList.toggle("aktiv", eigene);
  $(".akzent-picker").style.setProperty("--farbe", eigene ? hex : "transparent");
  $(".akzent-vorschau").style.background = hex;
  if (document.activeElement !== $("#akzent-hex")) $("#akzent-hex").value = eigene ? hex.toUpperCase() : "";
  $("#akzent-hex").classList.remove("fehlerhaft");
  $("#akzent-hinweis").hidden = !d.kontrast;
}

function setzeAkzent(akzent, { vonRegler = false } = {}) {
  window.darstellung.setze({ akzent });
  zeigeAkzent();
  if (!vonRegler && !$("#akzent-panel").hidden) zeigeRegler(hexZuHsl(window.darstellung.akzentHex()));
}

// ---------- Eigener Farbwähler (Farbton / Sättigung / Helligkeit) ----------
// Statt <input type="color">: dessen Android-Fenster ist immer hell und folgt nicht dem Farbschema.
function hexZuHsl(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.substr(i, 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (d) {
    s = d / (1 - Math.abs(2 * l - 1));
    h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
}

function hslZuHex(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return "#" + [f(0), f(8), f(4)].map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
}

const regler = (k) => $(`#akzent-panel [data-hsl="${k}"]`);

/** Regler auf HSL-Werte stellen und ihre Farbverläufe anpassen. */
function zeigeRegler([h, s, l]) {
  regler("h").value = h;
  regler("s").value = s;
  regler("l").value = Math.min(90, Math.max(5, l));
  zeigeVerlaeufe(h, s, l);
}

function zeigeVerlaeufe(h, s, l) {
  const toene = [0, 60, 120, 180, 240, 300, 360].map((t) => `hsl(${t} ${s}% ${l}%)`).join(", ");
  regler("h").style.setProperty("--spur", `linear-gradient(to right, ${toene})`);
  regler("s").style.setProperty("--spur", `linear-gradient(to right, hsl(${h} 0% ${l}%), hsl(${h} 100% ${l}%))`);
  regler("l").style.setProperty("--spur", `linear-gradient(to right, hsl(${h} ${s}% 5%), hsl(${h} ${s}% 50%), hsl(${h} ${s}% 90%))`);
}

$("#akzent-picker").addEventListener("click", () => {
  const panel = $("#akzent-panel");
  panel.hidden = !panel.hidden;
  $("#akzent-picker").setAttribute("aria-expanded", !panel.hidden);
  if (!panel.hidden) {
    zeigeRegler(hexZuHsl(window.darstellung.akzentHex()));
    panel.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
});

// Regler: Farbe live übernehmen
$("#akzent-panel").addEventListener("input", (e) => {
  if (!e.target.dataset.hsl) return;
  const [h, s, l] = ["h", "s", "l"].map((k) => Number(regler(k).value));
  zeigeVerlaeufe(h, s, l);
  setzeAkzent(hslZuHex(h, s, l), { vonRegler: true });
});

$("#akzent-wahl").addEventListener("click", (e) => {
  const key = e.target.closest("[data-akzent]")?.dataset.akzent;
  if (key) setzeAkzent(key);
});

// HEX-Eingabe: übernehmen, sobald der Code gültig ist (#RGB oder #RRGGBB)
$("#akzent-hex").addEventListener("input", (e) => {
  const hex = window.darstellung.normHex(e.target.value);
  const fertig = e.target.value.replace("#", "").length >= 6;
  e.target.classList.toggle("fehlerhaft", !hex && fertig);
  if (hex && (fertig || e.target.value.replace("#", "").length === 3)) setzeAkzent(hex);
});
$("#akzent-hex").addEventListener("change", (e) => {
  const hex = window.darstellung.normHex(e.target.value);
  if (hex) setzeAkzent(hex);
  else if (e.target.value.trim()) e.target.classList.add("fehlerhaft");
});

$("#thema-wahl").addEventListener("click", (e) => {
  const thema = e.target.closest(".thema-knopf")?.dataset.thema; // nicht <html data-thema> treffen
  if (!thema) return;
  window.darstellung.setze({ thema });
  zeigeDarstellung();
});

$("#kontrast-wahl").addEventListener("click", () => {
  window.darstellung.setze({ kontrast: !window.darstellung.lade().kontrast });
  zeigeDarstellung();
});

$("#einstellungen-oeffnen").addEventListener("click", () => {
  zeigeDarstellung();
  zeigeEinstellungsstatus();
  zeigeAppInfo();
  meldung($("#einstellungen-meldung"), "");
  oeffneBlatt("#einstellungen");
});

// ---------- App-Info (ganz unten in den Einstellungen) ----------
// Bei neuen Versionen mit versionName/versionCode in android/app/build.gradle abgleichen.
const APP_VERSION = "1.4";
const APP_BUILD = 5;

function zeigeAppInfo() {
  const umgebung = IST_ANDROID_APP ? "Android-App" : "Web-App";
  $("#app-info").innerHTML =
    `Copyjobs Mobile · Version ${APP_VERSION} (Build ${APP_BUILD}) · ${umgebung}<br>` +
    `Preisliste: Stand ${esc(speicher.stand())}<br>` +
    `Diese App wurde mit Hilfe generativer AI erstellt`;
}

// ---------- Export / Import ----------
// Datei: in der Android-App über das eigene Plugin „DateiExport“ (System-Dialog „Speichern unter“),
// im Browser als Download.
$("#export-datei").addEventListener("click", async () => {
  const inhalt = speicher.exportieren();
  const dateiname = `preisliste-${new Date().toISOString().slice(0, 10)}.json`;
  const cap = window.Capacitor;
  try {
    if (cap?.isPluginAvailable?.("DateiExport")) {
      const { gespeichert } = await cap.nativePromise("DateiExport", "speichern", { dateiname, inhalt, mimeTyp: "application/json" });
      if (gespeichert) meldung($("#einstellungen-meldung"), `Preisliste als ${dateiname} gespeichert.`, true);
      else meldung($("#einstellungen-meldung"), "");
    } else {
      const url = URL.createObjectURL(new Blob([inhalt], { type: "application/json" }));
      Object.assign(document.createElement("a"), { href: url, download: dateiname }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      meldung($("#einstellungen-meldung"), `Preisliste als ${dateiname} heruntergeladen.`, true);
    }
  } catch (e) {
    meldung($("#einstellungen-meldung"), `Export fehlgeschlagen: ${e.message ?? e}`);
  }
});

// Zwischenablage
$("#exportieren").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(speicher.exportieren());
    meldung($("#einstellungen-meldung"), "Preisliste in die Zwischenablage kopiert.", true);
  } catch {
    meldung($("#einstellungen-meldung"), "Kein Zugriff auf die Zwischenablage – bitte als Datei exportieren.");
  }
});

function importiereText(text) {
  try {
    const n = speicher.importieren(text);
    nachPreisaenderung();
    meldung($("#einstellungen-meldung"), `${n} Produkte übernommen.`, true);
  } catch (e) {
    meldung($("#einstellungen-meldung"), `Import fehlgeschlagen: ${e.message}`);
  }
}

$("#importieren").addEventListener("click", () => $("#import-datei").click());

$("#import-datei").addEventListener("change", async (e) => {
  const datei = e.target.files?.[0];
  e.target.value = ""; // dieselbe Datei später erneut wählbar
  if (datei) importiereText(await datei.text());
});

$("#importieren-ablage").addEventListener("click", async () => {
  let text;
  try {
    text = await navigator.clipboard.readText();
  } catch {
    return meldung($("#einstellungen-meldung"), "Zwischenablage nicht lesbar – bitte als Datei importieren.");
  }
  if (!text.trim()) return meldung($("#einstellungen-meldung"), "Die Zwischenablage ist leer.");
  importiereText(text);
});

sicherheitsklick($("#alles-reset"), () => {
  speicher.allesZuruecksetzen();
  nachPreisaenderung();
  meldung($("#einstellungen-meldung"), "Alle Preise auf die Preisliste zurückgesetzt.", true);
});

// ---------- Start ----------
zeigeListe();

// Höhe der Kopfleiste für das Layout „von unten“ (Summe klebt direkt darunter)
new ResizeObserver(() => {
  document.documentElement.style.setProperty("--kopf-hoehe", `${$(".kopf").offsetHeight}px`);
}).observe($(".kopf"));

// Offline-Fähigkeit im Browser (in der Capacitor-App nicht nötig, dort liegt alles lokal)
if ("serviceWorker" in navigator && !window.Capacitor) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
