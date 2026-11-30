// Service Worker: macht die PWA im Browser offline nutzbar.
// Bei jeder Änderung an Dateien oder Preisen die Version hochzählen,
// sonst sehen bereits installierte Geräte die alte Fassung.
const VERSION = "v47";
const DATEIEN = [
  "./",
  "index.html",
  "css/style.css",
  "js/app.js",
  "js/darstellung.js",
  "js/rechner.js",
  "js/preisformat.js",
  "data/preisliste.json",
  "data/preisliste.schema.json",
  "data/unsichere-preise.json",
  "data/unsichere-preise.schema.json",
  "js/speicher.js",
  "js/editor.js",
  "manifest.webmanifest",
  "icons/logo.svg",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(DATEIEN)));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  // Preisliste und Prüfhinweise: zuerst aus dem Netz (damit Änderungen sofort ankommen), offline aus dem Cache
  const pfad = new URL(e.request.url).pathname;
  if (pfad.endsWith("/data/preisliste.json") || pfad.endsWith("/data/unsichere-preise.json")) {
    e.respondWith(
      fetch(e.request)
        .then((antwort) => {
          const kopie = antwort.clone();
          caches.open(VERSION).then((c) => c.put(e.request, kopie));
          return antwort;
        })
        .catch(() => caches.match(e.request, { ignoreSearch: true }))
    );
    return;
  }
  e.respondWith(caches.match(e.request).then((treffer) => treffer ?? fetch(e.request)));
});
