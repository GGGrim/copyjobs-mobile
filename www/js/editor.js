// Formular zum Bearbeiten der Preise eines Produkts.
// Bearbeitet werden nur Zahlen (Preise, Aufpreise, Rabatte, Gebühren).
// Neue Produkte, Varianten oder Staffelgrenzen werden in data/preisliste.json angelegt.

import { mengenpunkte } from "./rechner.js";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// 1.2 → "1,20", 0.045 → "0,045", 30 (Prozent) → "30,00" bleibt lesbar
const alsText = (w) => {
  if (w == null) return "";
  const text = String(w);
  const stellen = text.includes(".") ? text.split(".")[1].length : 0;
  return w.toFixed(Math.max(2, stellen)).replace(".", ",");
};

function feld(pfad, wert, { leerErlaubt = false, label = "", unsicher = false } = {}) {
  return `<input class="preisfeld${unsicher ? " unsicher-feld" : ""}" inputmode="decimal" autocomplete="off"
    title="${unsicher ? "Unsicherer Preis – Ändern markiert ihn als geprüft" : ""}"
    aria-label="${esc(label)}${unsicher ? " (unsicher)" : ""}" data-pfad="${esc(JSON.stringify(pfad))}"
    ${leerErlaubt ? 'data-leer="1"' : ""} value="${esc(alsText(wert))}">`;
}

function tabelle(kopf, zeilen) {
  return `<div class="tabelle-scroll"><table class="edit-tabelle">
    <tr><th></th>${kopf.map((k) => `<th>${esc(k)}</th>`).join("")}</tr>
    ${zeilen.map(([name, zellen]) => `<tr><th>${esc(name)}</th>${zellen.map((z) => `<td>${z}</td>`).join("")}</tr>`).join("")}
  </table></div>`;
}

/** Baut das Formular für Produkt p in container. */
export function zeigeEditor(container, p) {
  const punkte = mengenpunkte(p);
  const kopf = punkte.map((n) => (p.typ === "paket" ? `${n} Stk.` : n === 0 ? "Preis" : `ab ${n}`));
  const teile = [];

  // Hauptpreise
  const einheit = p.typ === "paket" ? "Paketpreis" : `Preis pro ${p.einheit}`;
  const reihen = Array.isArray(p.preise)
    ? [["Preis", p.preise, ["preise"], ""]]
    : Object.entries(p.preise).map(([k, r]) => [k, r, ["preise", k], k]);
  const unsicher = (schl, i) => p.unsicher?.[schl] === true || (Array.isArray(p.unsicher?.[schl]) && p.unsicher[schl].includes(i));
  const anzahlUnsicher = reihen.reduce((s, [, r, , schl]) => s + r.filter((_, i) => unsicher(schl, i)).length, 0);
  teile.push(`<h3>${esc(einheit)}</h3>` +
    (anzahlUnsicher ? `<p class="unsicher-hinweis">⚠ Orange umrandete Preise sind unsicher (Platzhalter bzw. auffälliger Wert).
      Ändern Sie einen Wert, gilt er als geprüft.</p>` : "") +
    tabelle(kopf, reihen.map(([name, r, basis, schl]) =>
      [name, r.map((w, i) => feld([...basis, i], w, { leerErlaubt: true, label: `${name} ${kopf[i]}`, unsicher: unsicher(schl, i) }))]
    )));

  // Aufpreise
  if (p.aufpreise?.length) {
    const html = p.aufpreise.map((a, i) => {
      const basis = ["aufpreise", i];
      const titel = a.gruppe ? `${a.gruppe}: ${a.name}` : a.name;
      if (a.art === "prozent") {
        return `<label class="editzeile">${esc(titel)} <span>+ ${feld([...basis, "prozent"], a.prozent, { label: titel })} %</span></label>`;
      }
      const art = a.art === "pauschal" ? "pauschal" : "je Einheit";
      if (Array.isArray(a.preise)) {
        return `<div class="editblock"><div>${esc(titel)} <small>(${art})</small></div>` +
          tabelle(a.staffeln.map((s) => `ab ${s}`), [["€", a.preise.map((w, k) => feld([...basis, "preise", k], w, { label: `${titel} ab ${a.staffeln[k]}` }))]]) +
          `</div>`;
      }
      if (a.preis !== null && typeof a.preis === "object") {
        return `<div class="editblock"><div>${esc(titel)} <small>(${art})</small></div>` +
          Object.entries(a.preis).map(([k, w]) =>
            `<label class="editzeile">${esc(k)} <span>${feld([...basis, "preis", k], w, { label: `${titel} ${k}` })} €</span></label>`
          ).join("") + `</div>`;
      }
      return `<label class="editzeile">${esc(titel)} <small>(${art})</small> <span>${feld([...basis, "preis"], a.preis, { label: titel })} €</span></label>`;
    }).join("");
    teile.push(`<h3>Aufpreise</h3>${html}`);
  }

  // Rabatt
  if (p.rabatt?.length) {
    teile.push(`<h3>Rabatt pro Vorlage</h3>` + p.rabatt.map((r, i) =>
      `<label class="editzeile">ab ${r.ab} ${esc(p.einheit)} <span>− ${feld(["rabatt", i, "prozent"], r.prozent, { label: `Rabatt ab ${r.ab}` })} %</span></label>`
    ).join(""));
  }

  // Kleinauftrag
  if (p.kleinauftrag) {
    teile.push(`<h3>Whatsapp &amp; Email Gebühr</h3>
      <label class="editzeile">Auftrag unter <span>${feld(["kleinauftrag", "unter"], p.kleinauftrag.unter, { label: "Grenze" })} €</span></label>
      <label class="editzeile">Gebühr <span>${feld(["kleinauftrag", "gebuehr"], p.kleinauftrag.gebuehr, { label: "Gebühr" })} €</span></label>`);
  }

  container.innerHTML = teile.join("");
}

/** Liest das Formular aus und gibt ein geändertes Produkt zurück. Wirft bei Fehleingaben. */
export function sammle(container, p) {
  const neu = JSON.parse(JSON.stringify(p));
  let fehler = 0;
  for (const input of container.querySelectorAll(".preisfeld")) {
    input.classList.remove("fehlerhaft");
    const text = input.value.trim().replace(",", ".");
    let wert;
    if (text === "" && input.dataset.leer) wert = null;
    else {
      wert = Number(text);
      if (text === "" || !Number.isFinite(wert) || wert < 0) {
        input.classList.add("fehlerhaft");
        fehler++;
        continue;
      }
    }
    const pfad = JSON.parse(input.dataset.pfad);
    let ziel = neu;
    for (const schritt of pfad.slice(0, -1)) ziel = ziel[schritt];
    // Geänderter unsicherer Preis gilt als geprüft (Markierung verschwindet)
    if (input.classList.contains("unsicher-feld") && ziel[pfad.at(-1)] !== wert) {
      const schl = pfad.length === 3 ? pfad[1] : "";
      neu.bestaetigt ??= {};
      neu.bestaetigt[schl] = [...new Set([...(neu.bestaetigt[schl] ?? []), pfad.at(-1)])];
    }
    ziel[pfad.at(-1)] = wert;
  }
  if (fehler) throw new Error(`${fehler} Feld${fehler > 1 ? "er" : ""} ungültig – bitte Zahl eingeben.`);
  return neu;
}
