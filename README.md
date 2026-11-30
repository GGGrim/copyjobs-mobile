# Copyjobs Mobile

📘 **[Anleitung als PDF](Copyjobs-Mobile-Anleitung.pdf)** · 🌐 **[Web-App öffnen](https://gggrim.github.io/copyjobs-mobile/)** · 📱 **[Android-App (Releases)](https://github.com/GGGrim/copyjobs-mobile/releases)**

Technischer Name/Ordner: `produktrechner`, Android-Paket `de.copyshop.produktrechner` (nicht ändern – sonst gilt die App als neue App, Updates und gespeicherte Daten gehen verloren).

Preisrechner für Copyshop-Produkte mit Mengenrabatten. Er läuft als PWA im Browser und als Android-App über Capacitor. Der Code ist reines JavaScript ohne Build-Schritt.

## Aufbau

```
www/
  index.html                  Oberfläche
  css/style.css               Mobile-first, Hell/Dunkel/AMOLED/Hoher Kontrast
  data/preisliste.json        PREISLISTE – alle Produkte und Preise  ← hier pflegen
  data/preisliste.schema.json Beschreibung des Formats (JSON Schema) für App und andere Software
  data/unsichere-preise.json  Prüfhinweise: Platzhalter/auffällige Preise (App markiert sie orange) – nicht Teil der Preisliste
  data/unsichere-preise.schema.json  Format der Prüfhinweise
  js/preisformat.js           Umwandlung preisliste.json ↔ internes Format
  js/rechner.js               Rechenlogik (ohne DOM, wiederverwendbar)
  js/speicher.js              Lädt die Preisliste; in der App geänderte Preise (localStorage), Export/Import
  js/editor.js                Formular zum Bearbeiten der Preise eines Produkts
  js/darstellung.js           Farbschema
  js/app.js                   Oberfläche: Posten, Rechner, Einstellungen
  sw.js                       Offline-Cache für die PWA
  manifest.webmanifest
PREISLISTE-NOTIZEN.md         Anmerkungen zur Preisliste (offene Punkte, ❓-Platzhalter)
tests/rechner.test.js         Tests der Rechenlogik und der Preisliste
capacitor.config.json
```

## Preise pflegen

**In der Datei:** `www/data/preisliste.json`. Das Format ist in `www/data/preisliste.schema.json` beschrieben; Editoren wie VS Code prüfen die Datei damit automatisch. Anmerkungen (z. B. Stellen mit ❓, die auf dem Foto der Preisliste nicht lesbar waren) stehen in `PREISLISTE-NOTIZEN.md` – JSON kennt keine Kommentare. Nach Änderungen `npm test` ausführen: prüft u. a., ob die Datei zum Schema passt.

**In der App:** ⚙ → „✎ Preisliste bearbeiten“ → Produkt antippen. Dort lassen sich alle Zahlen ändern: Preise, Aufpreise, Rabatte und Gebühren. Geänderte Produkte bekommen den Hinweis „geändert“.

- Änderungen in der App werden nur auf dem jeweiligen Gerät gespeichert (nur die Preise; Name, Kategorie, Auswahl usw. kommen immer aus der Datei).
- Unter ⚙ → „Exportieren“ wird die komplette Preisliste im Format von `preisliste.json` kopiert. Damit kannst du sie sichern, auf ein anderes Gerät übertragen („Importieren“) oder `www/data/preisliste.json` direkt ersetzen.
- Neue Produkte, Varianten oder Staffelgrenzen legst du in `preisliste.json` an.
- Änderst du Preise in der Datei, die auf einem Gerät schon geändert wurden, gilt dort weiter die App-Version, bis du sie „Auf Preisliste zurücksetzen“ lässt.

## Preisliste in anderer Software

`www/data/preisliste.json` ist normales JSON (UTF-8, Preise in Euro als Zahl mit Punkt). Jedes Produkt hat eine feste `id`, eine `preisart` (`staffel`, `paket`, `frei`) und unter `varianten` einen Eintrag je Auswahl-Kombination mit den Preisen je Staffel/Paketgröße. Alle Felder sind im Schema beschrieben. Die Berechnungsregeln (Staffeln, A3 = 2 × A4, Zwischenmengen bei Paketen, Wunschgrößen, Kleinauftrag) stehen ebenfalls dort in den `description`-Feldern.

## Lokal testen

```bash
npm test                         # Rechenlogik prüfen
python -m http.server -d www     # dann http://localhost:8000 öffnen
```

Über `file://` geht es nicht, weil ES-Module einen Server brauchen.

## Android-App bauen

Voraussetzungen sind Node.js (aktuelle LTS), Android Studio und ein JDK (unter Arch z. B. `android-studio` aus dem AUR).

```bash
npm install
npx cap add android      # einmalig, legt den Ordner android/ an
npx cap sync android     # nach jeder Änderung in www/
npx cap open android     # in Android Studio öffnen → Run aufs Handy
```

Ohne Android Studio ein Debug-APK bauen:

```bash
cd android && ./gradlew assembleDebug
# → android/app/build/outputs/apk/debug/app-debug.apk
```

## Hinweis PWA

Nach Preisänderungen in `sw.js` die `VERSION` hochzählen, sonst zeigen installierte PWAs noch die alten Preise. In der Capacitor-App ist das nicht nötig, dort reicht `npx cap sync`.
