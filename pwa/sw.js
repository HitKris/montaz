// Montaż — praca bez internetu i paczka z „Udostępnij” (Android). WERSJA podmienia build.mjs, więc nowa wersja strony
// zastępuje starą pamięć podręczną. Udostępniony plik zostaje w telefonie; „Moje projekty” (api.php) zawsze z sieci.
const WERSJA = "montaz-/*WERSJA*/";
const PLIKI = ["./", "manifest.webmanifest", "ikona-192.png", "ikona-512.png", "ikona-maskable-512.png", "ikona-180.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(WERSJA).then((c) => c.addAll(PLIKI)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith("montaz-") && n !== WERSJA && n !== "montaz-udostepniona").map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || u.pathname.endsWith("/api.php")) return;
  // „Udostępnij → Montaż”: plik z formularza do pamięci, strona go odbierze (?udostepniona)
  if (e.request.method === "POST" && u.pathname.endsWith("/udostepnij")) {
    e.respondWith((async () => {
      const f = (await e.request.formData()).get("paczka");
      if (f && typeof f !== "string") await (await caches.open("montaz-udostepniona")).put("udostepniona.json", new Response(f));
      return Response.redirect("./?udostepniona", 303);
    })());
    return;
  }
  if (e.request.method !== "GET") return;
  // najpierw sieć (świeża wersja); bez internetu albo gdy sieć nie odpowiada 4 s (budowa, słaby zasięg) — z pamięci.
  // Strona zawsze pod „./”
  const k = e.request.mode === "navigate" ? "./" : e.request;
  const net = fetch(e.request).then((r) => {
    if (r.ok) { const c = r.clone(); caches.open(WERSJA).then((x) => x.put(k, c)); }
    return r;
  });
  const z = () => caches.match(k, { ignoreSearch: true });
  e.respondWith(Promise.race([net, new Promise((ok) => setTimeout(ok, 4000))])
    .then((r) => r || z().then((c) => c || net))
    .catch(() => z().then((c) => c || Response.error())));
});
