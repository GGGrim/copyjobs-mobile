# Notizen zur Preisliste

Anmerkungen zur Preisliste, die nicht in die JSON-Datei gehören (JSON kennt keine Kommentare).
Die Preise stehen in **`www/data/preisliste.json`**, das Format ist in
**`www/data/preisliste.schema.json`** beschrieben.

Stand: 2026-11-23 – übernommen aus **„Preisliste 2026.pdf“** und **„Flyer_Preise_2026.pdf“**.

## Quellen

| Bereich | Quelle |
|---|---|
| Kopien/Drucke, Papierzuschläge, Papierpakete, Großformat, Plakate, Visitenkarten, Laminieren, Scannen, Ausweiskopie | Preisliste 2026.pdf |
| Flyer (4-farbig) | Flyer_Preise_2026.pdf, Seite 2 |
| Flyer (s/w) | Preisliste 2026.pdf („Flyer schwarz/weiss 80 Gr. Papier“) |
| Bindungen (Spirale, Hardcover, Fastback, Bindung Druck) | **nur** Flyer_Preise_2026.pdf, Seite 1 („Facharbeiten Preise“) – die Bindungspreise der Preisliste 2026 werden bewusst nicht verwendet |
| Fotodruck (Fotopapier), Fotoleinwand, Outdoor-Klebefolie | Flyer_Preise_2026.pdf, Seite 1 |

## Markierung unsicherer Preise in der App

Unsichere Preise werden in der App **orange gewellt unterstrichen** (Postensumme, Stückpreis,
Gesamtsumme) mit kurzem Grund darunter:

- **In `www/data/unsichere-preise.json` eingetragen** (bewusst getrennt von `preisliste.json`, die nur
  Staffeln und Preise enthält): je Eintrag `produkt`, `auswahl`, optional `mengen` (z. B. `[1000]`;
  ohne = ganze Preiszeile) und `grund` (wird in der App angezeigt). Aktuell: die auffälligen
  Flyer-Werte unten. Format: `unsichere-preise.schema.json`.
- **Von der App hergeleitet:** Fotoleinwand-Wunschgröße (außer sie entspricht einer Standardgröße) und
  Paketpreise über der größten Paketgröße (hochgerechnet).
- **Geprüft:** Ändert man einen markierten Preis im Preis-Editor, gilt er auf diesem Gerät als geprüft.
  Dauerhaft: den Eintrag aus `unsichere-preise.json` löschen.

## Offene Punkte – bitte prüfen / nachreichen

- **Bindung Druck, s/w:** bestätigt (2026-11-30): bis 50 Seiten 0,25 €, bis 100 Seiten 0,20 €, ab 100 Seiten 0,13 €.
- **Bindung Druck:** nur einseitig (beidseitig wird nicht angeboten). Staffel: 1–50 / 51–100 / ab 101 Seiten.
- **Entfallen** (stehen nur in der Preisliste 2026, die für Bindungen nicht gilt):
  Softcover-Leimbindung, Metall-Spirale 2:1 (+3,50 €), Beschriftung Hardcover (+3,00 €).
- **Flyer – auffällige Werte in Seite 2**, unverändert übernommen, bitte gegenprüfen:
  - A6 4/0 170 g, 1000 Stk: 52,50 € – günstiger als 135 g (57,50 €)
  - A5 4/0 135 g: 200 und 250 Stk beide 46,50 €
  - A5 4/4 300 g: 500 Stk 91,50 € – günstiger als 250 Stk (92,75 €)
  - A4 4/4 135 g, 100 Stk: 41,50 € – günstiger als 100 g (46,50 €)
  - DL 4/0 300 g, 500 Stk: 78,28 € (ungerader Centbetrag)
- **Flyer A3:** 500/1000 Stk „Anfrage“, 300 g ab 150 Stk „–“, kein 250 g → in der App „auf Anfrage“ bzw. nicht wählbar.
- **Fotoleinwand Wunschgröße:** Preis wird über die Fläche zwischen den Standardgrößen interpoliert
  (über 80×160 cm mit derselben Steigung weiter, max. 90×160 cm laut Preisliste). Offen: auf 0,50 €/1 € runden?

## Anmerkungen je Produkt

### Servicekopie/-druck (`servicekopie`)
- Staffel: Einzel · 2–10 · ab 10 · ab 20 · ab 50 · ab 100 · ab 500 · ab 1000.
- **Menge = Blätter (Drucke).** Preise gelten je bedruckter A4-Seite:
  - **Beidseitig** (`seitenfaktor` = 2): Grundpreis doppelt, Papieraufpreis (> 80 g) nur einmal je Blatt.
  - **A3** (`mengenfaktor` = 2): doppelte Fläche → Grundpreis doppelt **und** Papieraufpreis doppelt.
  - **A3 beidseitig:** Grundpreis × 4, Papieraufpreis × 2.
  - Die Staffel richtet sich nach den gedruckten A4-Seiten (z. B. 10 Blatt A3 beidseitig = 40 Seiten → „ab 20“).
- **Beidseitig:** s/w 1/1 ab 100: 0,08 €, ab 500: 0,06 €, ab 1000: 0,04 €; farbig 4/4 ab 500: 0,16 €,
  ab 1000: 0,14 €. Darunter wie einseitig.
- **Papierzuschläge** pro Blatt mit Staffel 1 · ab 10 · ab 50 · ab 500 (100 g ab 500: 0,02 €; 300 g ab 10: 0,30 €).
- **Skalieren/Anpassen:** Liste „ab 0,50 €“ – eingetragen 0,50 € pauschal.
- **Kleinauftrag** (App: „Whatsapp & Email Gebühr“): „Gebühr unter 5 € = 1 €“, einmal pro Auftrag.
- Nicht in der App: SB-Kopie/Druck, SB-Kopierkarten, Services (Ausschießen, Schneiden, Anschnitt).

### Flyer (`flyer`)
- Ein Produkt mit Auswahl **Farbe** (4-farbig / s/w), **Format** (A6, DL, A5, A4, A3), **Seiten**
  (einseitig = 4/0 bzw. 1/0, beidseitig = 4/4 bzw. 1/1) und **Papier** (100–300 g, 80 g nur s/w).
- Mengen 25 · 50 · 100 · 150 · 200 · 250 · 500 · 1000. Zwischenmengen zum Stückpreis der nächstkleineren Menge.
- **s/w:** nur A5/A4, nur 1000er-Paket (kleinere Mengen = ganzes Paket). 100 g = 80 g-Preis + 10 € (A5) bzw. + 20 € (A4).
- Same-Day-Preise der Preisliste 2026 sind identisch mit Seite 2 (100 g) und daher enthalten.

### Bindungen
- „bei uns“ = bei uns gedruckt, „extern“ = Druck extern (angeliefert).
- **Hardcover:** Stärken AA–B, C–D, E–G. Express unter 2 Std. +10 €, Ultra-Express unter 30 Min. +30 € (pro Posten).
- **Fastback:** narrow / medium / wide. **Spiralbindung A4:** bis 11 mm / bis 16 mm / ab 16 mm.

### Großformat
- **Techn. Zeichnung:** A2 2,50 €, A1 4,00 €, A0 6,50 €; geschnitten +0,20 €, gefalzt +0,50 €; m² 7,00 €.
  Rabatt ab 5 Drucken pro Vorlage 5 %, ab 10: 10 %. Same-Day +10 %.
- **Foto-/Posterdruck:** Fotopapier 240 g (Seite 1: „Semi Gloss“, Preisliste: „Satin“) – Seite 1 und die
  Großformat-Fotodrucke der Preisliste sind zusammengeführt (40×50, 60×80, 80×120 identisch).
  Rabatt ab 2 Stk 5 %, ab 5 Stk 10 %. m²-Preis 24,50 € bleibt als eigenes Produkt.
- **Fotoleinwand** und **Outdoor-Klebefolie:** Rabatt ab 2 Stk 5 %, ab 5 Stk 10 %.
- Nicht in der App: Fotodruck auf Plakatpapier 140 g (Seite 1).

### Umschläge (Kategorie „Umschläge“, 2026-11-30)
- Klarsichtfolie 0,15 € · C6 0,20 € · C5 0,40 € · DL 0,40 € · C4 0,50 € · B4 0,60 € · B4 Falte 1,00 € (je Stück).

### Scannen
- Servicescan A4/A3: 1,50 € · ab 5: 1,00 € · ab 20: 0,50 € · ab 100: „siehe Servicekopien“ → 0,10 € eingetragen.

## Kurzüberblick Format (Details im Schema)

- `preisart`: `staffel` (Preis je Einheit nach Menge), `paket` (Festpreise für Paketgrößen),
  `frei` (Preis wird bei der Eingabe eingetippt: AW Arbeitsaufwand, Sonderauftrag).
- `varianten`: ein Eintrag je Kombination der `auswahl`. Fehlende Kombinationen = gibt es nicht.
  Jede Preiszeile hat so viele Werte wie `staffeln` bzw. `pakete`; `null` = nicht verfügbar / auf Anfrage.
- `id` nie ändern – daran hängen Preisänderungen, die auf den Geräten gespeichert sind.
- Die Reihenfolge der Produkte in der Datei bestimmt die Reihenfolge in der App („Sonstiges“ steht am Ende).
