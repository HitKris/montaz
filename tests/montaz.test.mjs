// Test Montażu: paczka z prawdziwego projektu (Projektant Kuchni 3D → „Paczka dla montażysty”) → dist/montaz.html na komputerze
// i w trybie telefonu (375 px): przejście po wszystkich szafkach z kartami, 3D, rysunki, brak cen. Zrzuty w tests/out/.
// Uruchom: node build.mjs && node tests/montaz.test.mjs [projekt.json]
// (Playwright i Chrome z Projektanta; nie uruchamiać równolegle z jego smoke).
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join, dirname, extname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { paczka, PROJEKTANT } from "../tools/paczka-z-projektu.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "tests", "out");
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(join(PROJEKTANT, "package.json"))("playwright");

let failures = 0;
const check = (ok, msg) => { console.log((ok ? "  ✓ " : "  ✗ ") + msg); if (!ok) failures++; };

const proj = process.argv[2] || [join(PROJEKTANT, "projekty", "pmwtjm83iy3ft.json"), join(PROJEKTANT, "tests", "dane", "wyspa-gaggenau.json")].find(existsSync);
const browser = await chromium.launch({ channel: "chrome" });

// 1. paczka z projektanta
const d = await paczka(proj, browser);
const p = JSON.parse(d.data), n = p.szafki.length;
const pkFile = join(out, "paczka.json");
writeFileSync(pkFile, d.data);
console.log(`paczka: ${d.filename}, ${Math.round(d.data.length / 1024)} KB, szafek ${n}, rysunków ${p.rysunki.length}, brył ${p.bryly.length}`);
check(p.format === "montaz-paczka" && n > 0 && d.filename.endsWith(" - montaż.json"), "paczka dla montażysty z projektu " + proj);
check([...p.kolejnosc].sort((a, b) => a - b).join() === p.szafki.map((s, i) => i).join(), "kolejność montażu obejmuje każdą szafkę raz");
const et = p.kolejnosc.map((i) => p.szafki[i].etap);
check(et.every((e, k) => !k || e >= et[k - 1]), "najpierw stojące, potem wiszące, na końcu pozostałe: " + et.join(""));
check(p.szafki.every((s) => s.karta.includes(`<h1>Nr ${s.no} · `) && s.karta.includes("Kolejność składania") && s.karta.includes("Okucia tej szafki")),
  "każda szafka ma kartę: nagłówek z numerem, okucia, kolejność składania");
check(p.rysunki.length >= 1 && p.rysunki[0].title === "Rzut z góry" && p.rysunki.every((r) => r.svg.startsWith("<svg")), "rysunki: rzut z góry + widoki ścian (SVG)");
check(p.szafki.every((s, i) => p.bryly.some((b) => b.mod === i)) && p.bryly.some((b) => b.mod === -2), "bryły 3D każdej szafki i pomieszczenia");
const price = JSON.stringify({ ...p, bryly: [], tex: [] }).match(/.{0,30}(\d\s?zł(?![a-ząćęłńóśźż])|PLN|brutto|netto|\bcen[aąy]\b).{0,30}/i);
check(!price, "w paczce nie ma cen" + (price ? ": " + price[0] : ""));
check(p.szafki.every((s) => !s.karta.includes("cd-qr")), "karty w paczce bez kodu QR (kod prowadzi do Montażu, w Montażu zbędny)");
check(!/"(tel|mail|notes)"/.test(d.data), "w paczce nie ma telefonu, e-maila ani notatek klienta");
// v2: tekstury dekorów (webp) i współrzędne UV — po 2 na każdy wierzchołek (3 współrzędne położenia)
const b64len = (s) => Buffer.from(s, "base64").length / 4;
const texB = p.bryly.filter((b) => b.t != null);
check(p.v === 2 && p.tex.length > 0 && p.tex.every((t) => /^data:image\/(webp|jpeg);base64,/.test(t)) && texB.length > 0
  && texB.every((b) => b.t < p.tex.length && b64len(b.uv) * 3 === b64len(b.p) * 2),
  `tekstury dekorów w paczce: ${p.tex.length} obrazów (${Math.round(p.tex.join("").length / 1024)} KB), ${texB.length} brył z UV`);
check(p.szafki.every((s) => Array.isArray(s.el) && s.el.length > 0 && s.el.every((e) => e.n && /^(front|plyta|okucie|inne)$/.test(e.g)))
  && p.bryly.every((b) => b.e == null || (b.mod >= 0 && b.e < p.szafki[b.mod].el.length)) && p.bryly.filter((b) => b.mod >= 0).some((b) => b.e != null),
  "elementy szafek w paczce (fronty / formatki / okucia) i bryły przypisane do elementów");
// szuflada AxisPro (bok, prowadnica, łącznik — w 3D po kilka brył): na liście po jednej sztuce na stronę szuflady (2 × dno)
const axBad = p.szafki.filter((s) => { const dna = s.el.filter((e) => /^Dno/.test(e.n)).length;
  return ["Bok szuflady AxisPro", "Prowadnica AxisPro", "Łącznik tyłu AxisPro"].some((n) => { const k = s.el.filter((e) => e.n === n).length; return k && k !== 2 * dna; }); });
check(!axBad.length, "szuflady AxisPro: bok / prowadnica / łącznik liczone jak części, nie bryły 3D" + (axBad.length ? " — źle: Nr " + axBad.map((s) => s.no).join(", ") : ""));

// 2. Montaż na komputerze
const url = pathToFileURL(join(root, "dist", "montaz.html")).href;
const ctx = await browser.newContext({ viewport: { width: 1440, height: 880 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.route("**/*", (r) => (r.request().url().startsWith("file:") || r.request().url().startsWith("blob:") || r.request().url().startsWith("data:") ? r.continue() : r.abort()));
await page.goto(url);
check(await page.isVisible("#openBig"), "start: przycisk „Otwórz paczkę”");
await page.setInputFiles("#file", { name: "zly.json", mimeType: "application/json", buffer: Buffer.from('{"state":{}}') });
await page.waitForFunction(() => /nie jest paczka/.test(document.querySelector("#err").textContent));
check(true, "zły plik → komunikat");
await page.setInputFiles("#file", pkFile);
await page.waitForSelector("#stepTitle:not(:empty)");
const title = () => page.textContent("#stepTitle");
const cardH1 = () => page.$eval("#card", (f) => ((f.srcdoc.match(/<h1>([^<]*)<\/h1>/) || [])[1] || ""));
check((await page.textContent("#pjName")).includes(p.projekt.name) && (await page.textContent("#stepPos")).startsWith("Krok 1 z " + n), "nagłówek projektu i „Krok 1 z " + n + "”");
check((await page.$$("#steps [data-k]")).length === n, "lista wszystkich szafek w kolejności montażu");
let okAll = true, bad = "";
for (let k = 0; k < n; k++) {
  const s = p.szafki[p.kolejnosc[k]], h = await cardH1(), t = await title(), st = await page.evaluate(() => window.__mz);
  if (!(h === `Nr ${s.no} · ${s.name}` && t === h && st.at === k && st.szafka === p.kolejnosc[k])) { okAll = false; bad = `${k}: ${h} / ${t}`; break; }
  if (k === 4) { await page.waitForTimeout(800); await page.screenshot({ path: join(out, "komputer-montaz.png") }); }
  if (k < n - 1) await page.click("#next");
}
check(okAll, "przejście ▶ po wszystkich " + n + " szafkach: karta i 3D na bieżącej szafce " + bad);
check(await page.isDisabled("#next") && !(await page.isDisabled("#prev")), "na ostatniej szafce ▶ nieaktywny");
await page.keyboard.press("ArrowLeft");
check((await page.evaluate(() => window.__mz.at)) === n - 2, "strzałka ← cofa o szafkę");
await page.click('#steps [data-k="2"]');
check((await page.evaluate(() => window.__mz.at)) === 2, "klik w liście wybiera szafkę");
const fr = await page.$eval("#card", (f) => [f.contentDocument.body.innerText.length, f.offsetHeight]);
check(fr[0] > 200 && fr[1] > 600, "karta szafki widoczna w ramce (wysokość " + fr[1] + " px)");
check((await page.evaluate(() => window.__mz.meshes)) === p.bryly.length, "3D: wszystkie bryły na scenie");
// zamontowane szafki zasłaniające bieżącą robią się przezroczyste (w kuchni z wyspą / słupkami — choć na jednym kroku)
let faded = [];
for (let k = 3; k < n && !faded.length; k += 2) {
  await page.click(`#steps [data-k="${k}"]`); await page.waitForTimeout(700);
  faded = await page.evaluate(() => window.__mz.fade());
  const done = p.kolejnosc.slice(0, k);
  if (faded.some((i) => !done.includes(i))) { faded = ["zła szafka " + faded]; break; }
}
check(faded.length && typeof faded[0] === "number", "3D: zasłaniające szafki przezroczyste (tylko już zamontowane) " + faded.join(","));
// fronty: przycisk chowa fronty wszystkich szafek; Elementy: lista bieżącej szafki, odznaczenie chowa formatkę
const cur = p.kolejnosc[await page.evaluate(() => window.__mz.at)], sz = p.szafki[cur];
const nFront = p.bryly.filter((b) => b.mod >= 0 && b.e != null && p.szafki[b.mod].el[b.e].g === "front").length;
const vis0 = await page.evaluate(() => window.__mz.vis());
await page.click("#host1 .frontBtn");
check(nFront > 0 && (await page.evaluate(() => window.__mz.vis())) === vis0 - nFront, `przycisk Fronty chowa fronty (${nFront} brył)`);
await page.click("#host1 .frontBtn");
await page.click("#elBtn");
const plyty = sz.el.map((e, i) => [e, i]).filter(([e]) => e.g === "plyta");
check(await page.isVisible("#elPanel") && (await page.textContent("#elPanel")).includes(sz.el[0].n) && plyty.length > 0, "Elementy: lista elementów szafki Nr " + sz.no);
const pick1 = plyty[0][0].n, nPick = p.bryly.filter((b) => b.mod === cur && b.e != null && sz.el[b.e].n === pick1 && sz.el[b.e].g === "plyta").length;
await page.locator("#elPanel label", { hasText: pick1 }).first().click();
check((await page.evaluate(() => window.__mz.vis())) === vis0 - nPick, `odznaczenie „${pick1}” chowa tę formatkę`);
await page.click("#elPanel [data-all]");
check((await page.evaluate(() => window.__mz.vis())) === vis0, "„Pokaż wszystkie” przywraca elementy");
await page.screenshot({ path: join(out, "komputer-elementy.png") });
await page.click("#elBtn");
// piksele kanwy: coś narysowane (nie tylko tło)
const px = async (sel, pg = page) => pg.$eval(sel, (c) => { const g = document.createElement("canvas"); g.width = 60; g.height = 60; const x = g.getContext("2d"); x.drawImage(c, 0, 0, 60, 60);
  const d = x.getImageData(0, 0, 60, 60).data; let k = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 0 && d[i] < 200) k++; return k; });
await page.click('[data-tab="cale"]'); await page.waitForTimeout(900);
check(await px("#host2 canvas") > 50, "3D całości: kanwa w zakładce, coś narysowane");
await page.waitForFunction((k) => window.__mz.tex()[0] === k, p.tex.length, { timeout: 10000 }).catch(() => {});
const tx3 = await page.evaluate(() => window.__mz.tex());
check(tx3[0] === p.tex.length && tx3[1] === texB.length, "3D: tekstury dekorów wczytane i nałożone " + tx3.join(" / "));
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, "komputer-3d.png") });
await page.click("#wallBtn");
check((await page.getAttribute("#wallBtn", "aria-pressed")) === "false", "przycisk Ściany chowa pomieszczenie");
await page.click('[data-tab="rysunki"]');
await page.waitForFunction((k) => [...document.querySelectorAll("#rysunki img")].filter((i) => i.complete && i.naturalWidth > 0).length === k, p.rysunki.length);
check((await page.$$("#rysunki img")).length === p.rysunki.length, "rysunki: wszystkie arkusze jako obrazy (" + p.rysunki.length + ")");
await page.screenshot({ path: join(out, "komputer-rysunki.png") });
const txt = await page.evaluate(() => document.body.innerText + [...document.querySelectorAll("#card")].map((f) => f.contentDocument.body.innerText).join(""));
check(!/\d\s?zł(?![a-ząćęłńóśźż])|PLN|brutto|netto/i.test(txt), "na stronie nie ma cen");
// ostatnio otwierane: po ponownym otwarciu strony paczka jest na liście i otwiera się bez wybierania pliku
await page.reload();
await page.waitForSelector("#recentList .rp");
check((await page.textContent("#recentList")).includes(p.projekt.name), "start: paczka na liście „Ostatnio otwierane”");
await page.click("#recentList .rp");
await page.waitForSelector("#stepTitle:not(:empty)");
check((await page.evaluate(() => window.__mz.meshes)) === p.bryly.length, "otwarcie z listy bez wybierania pliku");
await page.click("#openBtn");
check(await page.isVisible("#start") && await page.isVisible("#recentList .rp"), "przycisk Projekty wraca do listy");
// kod QR z karty montażowej (Projektant cdQr): link #szafka=<nr>&pj=<nazwa> otwiera projekt z „Ostatnio otwierane” na tej szafce
{ const s = p.szafki[(p.kolejnosc || [0]).at(-1)], u = page.url().split("#")[0];
  await page.goto(u + "#szafka=" + encodeURIComponent(s.no) + "&pj=" + encodeURIComponent(p.projekt.name)); await page.reload();
  await page.waitForFunction((no) => (document.getElementById("stepTitle").textContent || "").startsWith("Nr " + no + " "), String(s.no), { timeout: 15000 }).catch(() => {});
  const qt = await page.textContent("#stepTitle"), qh = await page.evaluate(() => location.hash);
  await page.goto(u + "#szafka=1&pj=" + encodeURIComponent("Nie ma takiego")); await page.reload(); await page.waitForTimeout(800); const qe = await page.textContent("#err");
  check(qt.startsWith("Nr " + s.no + " ") && !qh && /nie ma projektu „Nie ma takiego”/.test(qe), "kod QR z karty: projekt z listy na szafce nr " + s.no + ", nieznany projekt = komunikat " + JSON.stringify([qt, qh, qe])); }
await page.goto(page.url().split("#")[0]); await page.reload();
// motyw ciemny: przełącznik zmienia kolory i zostaje zapamiętany po ponownym otwarciu
const bg = () => page.evaluate(() => [document.documentElement.dataset.theme, getComputedStyle(document.body).backgroundColor]);
const t0 = await bg();
await page.click("#themeBtn");
const t1 = await bg();
check(t0[0] !== t1[0] && t0[1] !== t1[1], "przycisk motywu zmienia motyw (" + t0[0] + " → " + t1[0] + ")");
await page.reload();
await page.waitForSelector("#recentList .rp");
check((await bg())[0] === t1[0], "motyw zapamiętany po ponownym otwarciu");
await page.click("#recentList .rp");
await page.waitForSelector("#stepTitle:not(:empty)");
await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
await page.waitForTimeout(400);
await page.screenshot({ path: join(out, "komputer-ciemny.png") });
await page.click("#themeBtn");
check(!errors.length, "bez błędów na stronie " + errors.join(" | "));
await ctx.close();

// 3. telefon 375 px
const mob = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const mp = await mob.newPage();
await mp.goto(url);
await mp.setInputFiles("#file", pkFile);
await mp.waitForSelector("#stepTitle:not(:empty)");
await mp.selectOption("#stepSel", "3");
check((await mp.evaluate(() => window.__mz.at)) === 3 && (await mp.textContent("#stepTitle")) === (await mp.$eval("#card", (f) => (f.srcdoc.match(/<h1>([^<]*)<\/h1>/) || [])[1])),
  "telefon: wybór szafki z listy rozwijanej");
await mp.tap("#next");
check((await mp.evaluate(() => window.__mz.at)) === 4, "telefon: ▶ dotykiem");
const ov = await mp.evaluate(() => document.documentElement.scrollWidth);
check(ov <= 375, "telefon: bez przewijania w bok (szerokość " + ov + ")");
const h3 = await mp.$eval("#host1", (e) => e.getBoundingClientRect().height);
check(h3 > 250 && await mp.isVisible("#stepSel") && !(await mp.isVisible("#steps")), "telefon: 3D nad kartą, lista jako rozwijana");
await mp.waitForTimeout(800);
await mp.screenshot({ path: join(out, "telefon-montaz.png") });
await mp.evaluate(() => window.scrollTo(0, 700)); await mp.waitForTimeout(200);
await mp.screenshot({ path: join(out, "telefon-karta.png") });
await mp.evaluate(() => window.scrollTo(0, 0));
await mp.tap('[data-tab="cale"]'); await mp.waitForTimeout(900);
check(await px("#host2 canvas", mp) > 50, "telefon: 3D całości narysowane");
await mp.screenshot({ path: join(out, "telefon-3d.png") });
await mp.tap('[data-tab="rysunki"]'); await mp.waitForTimeout(400);
await mp.screenshot({ path: join(out, "telefon-rysunki.png") });
await mob.close();

// 4. aplikacja (docs/ jak na GitHub Pages): manifest, instalacja, praca bez internetu, paczka z „Udostępnij”
const docs = join(root, "docs");
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const srv = createServer((q, r) => {
  let f = decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/^\/montaz\//, "/");
  if (f.endsWith("/")) f += "index.html";
  const fp = join(docs, f);
  if (!fp.startsWith(docs) || !existsSync(fp) || q.method !== "GET") { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "Content-Type": types[extname(fp)] || "application/octet-stream" }); r.end(readFileSync(fp));
});
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const base = `http://localhost:${srv.address().port}/montaz/`; // podkatalog jak na GitHub Pages (<konto>.github.io/montaz/)
const app = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const ap = await app.newPage();
const aerr = [];
ap.on("pageerror", (e) => aerr.push(e.message));
await ap.goto(base);
const man = await ap.evaluate(async () => { const l = document.querySelector("link[rel=manifest]"); return l && (await fetch(l.href)).json(); });
check(man && man.display === "standalone" && man.icons.some((i) => i.sizes === "512x512") && man.share_target && man.share_target.params.files[0].name === "paczka",
  "aplikacja: manifest (pełny ekran, ikony, „Udostępnij → Montaż”)");
await ap.evaluate(() => navigator.serviceWorker.ready);
await ap.reload();
check(await ap.evaluate(() => !!navigator.serviceWorker.controller), "aplikacja: sw.js obsługuje stronę");
await new Promise((ok) => srv.close(ok)); srv.closeAllConnections();
await ap.reload();
check(await ap.isVisible("#openBig") && await ap.evaluate(() => typeof THREE === "object"), "aplikacja bez internetu: strona otwiera się z pamięci telefonu");
// „Udostępnij” z WhatsAppa = POST pliku do ./udostepnij (sw.js), potem ./?udostepniona
await ap.evaluate(async (t) => { const f = new FormData(); f.append("paczka", new Blob([t], { type: "application/json" }), "p - montaż.json");
  await fetch("udostepnij", { method: "POST", body: f }); }, d.data);
await ap.goto(base + "?udostepniona");
await ap.waitForSelector("#stepTitle:not(:empty)", { timeout: 15000 }).catch(() => {});
check((await ap.evaluate(() => window.__mz && window.__mz.meshes)) === p.bryly.length, "aplikacja: paczka z „Udostępnij” otwiera się od razu (bez internetu)");
await ap.waitForTimeout(1200);
await ap.screenshot({ path: join(out, "aplikacja-montaz.png") });
await ap.click("#openBtn");
check(await ap.isVisible("#recentList .rp"), "aplikacja: udostępniona paczka zapamiętana na liście");
await ap.screenshot({ path: join(out, "aplikacja-start.png") });
check(!aerr.length, "aplikacja: bez błędów " + aerr.join(" | "));
await app.close();

await browser.close();
console.log(failures ? `\n${failures} błędów` : "\nWszystko OK");
process.exit(failures ? 1 : 0);
