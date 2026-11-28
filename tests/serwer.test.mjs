// Test serwera paczek (serwer/ → montaz-api): panel, Projektant „Wyślij montażyście”, Montaż „Moje projekty”.
// Potrzebuje ŚWIEŻEJ kopii serwera (pierwsze uruchomienie ustawia losowe hasło panelu) albo MONTAZ_HASLO.
// Uruchom: node build.mjs && node tests/serwer.test.mjs http://192.168.1.200:8090/montaz-api-test/ [projekt.json]
import { createRequire } from "node:module";
import { existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { randomBytes } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { projektant, PROJEKTANT } from "../tools/paczka-z-projektu.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "tests", "out");
mkdirSync(out, { recursive: true });
const base = (process.argv[2] || "").replace(/\/?$/, "/");
if (!/^https?:\/\//.test(base)) { console.log("Użycie: node tests/serwer.test.mjs <adres montaz-api/> [projekt.json]"); process.exit(1); }
const proj = process.argv[3] || [join(PROJEKTANT, "projekty", "pmwtjm83iy3ft.json"), join(PROJEKTANT, "tests", "dane", "wyspa-gaggenau.json")].find(existsSync);
const { chromium } = createRequire(join(PROJEKTANT, "package.json"))("playwright");
let failures = 0;
const check = (ok, msg) => { console.log((ok ? "  ✓ " : "  ✗ ") + msg); if (!ok) failures++; };
const browser = await chromium.launch({ channel: "chrome" });

// 1. panel: hasło (pierwsze uruchomienie), montażysta, link, klucz wysyłania
const actx = await browser.newContext();
const admin = await actx.newPage();
admin.on("dialog", (d) => d.accept());
await admin.goto(base + "admin.php");
const haslo = process.env.MONTAZ_HASLO || randomBytes(12).toString("hex");
if (await admin.isVisible('input[name="haslo2"]')) {
  await admin.fill('input[name="haslo"]', haslo); await admin.fill('input[name="haslo2"]', haslo); await admin.click("button.acc");
} else { await admin.fill('input[name="haslo"]', haslo); await admin.click("button.acc"); }
check(await admin.isVisible('input[name="imie"]'), "panel: logowanie");
const imie = "Test " + randomBytes(3).toString("hex");
await admin.fill('input[name="imie"]', imie); await admin.click('form:has(input[name="imie"]) button');
const row = () => admin.locator("tr", { hasText: imie }).first();
const link = await row().locator("input[readonly]").inputValue();
const ust = admin.locator("section", { hasText: "Klucz wysyłania" }).locator("input[readonly]");
const api = await ust.nth(0).inputValue(), klucz = await ust.nth(1).inputValue();
check(/#para=[0-9a-f]{40}&api=/.test(link) && api.endsWith("/api.php") && /^[0-9a-f]{40}$/.test(klucz), "panel: link do sparowania i klucz wysyłania");
for (const [u, h] of [["montazysci", {}], ["montazysci", { "X-Klucz": "zly" }], ["moje", { "X-Montazysta": "0".repeat(40) }]])
  check((await fetch(api + "?a=" + u, { headers: h })).status >= 400, "api bez dobrego klucza odmawia: " + u + " " + JSON.stringify(h));
check((await fetch(base + "dane/montaz.sqlite")).status === 403 && (await fetch(base + "dane/ustawienia.json")).status === 403, "dane/ niedostępne z sieci");
await admin.screenshot({ path: join(out, "panel.png"), fullPage: true });

// 2. Projektant: ⚙ adres + klucz, wybór montażysty, Wyślij (dwa razy — druga zastępuje pierwszą)
const { ctx: pctx, page: pr } = await projektant(proj, browser);
// Chrome pyta o dostęp do sieci lokalnej (serwer na TrueNAS) stron spoza komputera — w teście zgoda z góry
await pctx.grantPermissions(["local-network-access"]).catch(() => {});
await pr.click("#cdSend");
check(await pr.isVisible("#cdSendUrl"), "Projektant: pierwszy raz pyta o adres serwera i klucz");
await pr.fill("#cdSendUrl", base); await pr.fill("#cdSendKey", klucz); await pr.click("#cdSendSave");
await pr.waitForFunction((n) => [...document.querySelectorAll("#cdSendWho option")].some((o) => o.textContent === n), imie, { timeout: 15000 });
await pr.selectOption("#cdSendWho", { label: imie });
for (let i = 0; i < 2; i++) {
  await pr.click("#cdSendGo");
  await pr.waitForFunction(() => /Wysłano|Nie wysłano/.test(document.getElementById("cdSendMsg").textContent), null, { timeout: 90000 });
  const m = await pr.textContent("#cdSendMsg");
  check(m.startsWith("Wysłano do: " + imie), "Projektant: wysłano (" + (i + 1) + ") — " + m);
  if (!i) await pr.screenshot({ path: join(out, "projektant-wyslij.png") });
  await pr.evaluate(() => { document.getElementById("cdSendMsg").textContent = ""; });
}
await pctx.close();
await admin.reload();
check((await row().locator("td").nth(2).textContent()).trim() === "1", "ponowne wysłanie tego samego projektu zastępuje paczkę (1 na serwerze)");

// 3. Montaż: link z panelu łączy telefon, „Moje projekty” → pobranie → otwarcie
const mctx = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true });
await mctx.grantPermissions(["local-network-access"]).catch(() => {});
const mz = await mctx.newPage();
mz.on("dialog", (d) => d.accept());
const errors = []; mz.on("pageerror", (e) => errors.push(e.message));
await mz.goto(pathToFileURL(join(root, "dist", "montaz.html")).href + link.slice(link.indexOf("#")));
await mz.waitForSelector("#mineList button");
check(!(await mz.evaluate(() => location.hash)), "Montaż: klucz zniknął z paska adresu");
check((await mz.textContent("#mine")).includes(imie) && (await mz.textContent("#mineList")).includes("nowy"), "Montaż: „Moje projekty” z imieniem i znaczkiem „nowy”");
await mz.screenshot({ path: join(out, "telefon-moje-projekty.png") });
await mz.click("#mineList button");
await mz.waitForSelector("#stepTitle:not(:empty)", { timeout: 60000 });
check((await mz.evaluate(() => window.__mz.meshes)) > 0, "Montaż: projekt pobrany z serwera i otwarty w 3D");
await mz.click("#openBtn");
await mz.waitForFunction(() => document.querySelector("#mineList button") && !document.querySelector("#mineList .nowy"));
check(await mz.isVisible("#recentList .rp"), "po pobraniu: bez „nowy”, projekt w „Ostatnio otwierane” (offline)");
await admin.reload();
check(!(await admin.locator("tr", { hasText: imie }).last().textContent()).includes("jeszcze nie"), "panel: widać, że montażysta pobrał paczkę");

// 4. wyłączenie montażysty odcina telefon; usunięcie kasuje jego paczki
await row().locator('button:text-is("Wyłącz")').click();
await mz.reload();
await mz.waitForFunction(() => /dostępu/.test(document.getElementById("mineMsg").textContent), null, { timeout: 15000 });
check(true, "wyłączony montażysta: " + (await mz.textContent("#mineMsg")));
await row().locator('button:text-is("Usuń")').click();
await admin.waitForLoadState();
check(!(await admin.locator("body").textContent()).includes(imie), "panel: usunięcie montażysty z paczkami");
check(!errors.length, "Montaż bez błędów " + errors.join(" | "));
await browser.close();
console.log(failures ? `\n${failures} błędów` : "\nWszystko OK");
process.exit(failures ? 1 : 0);
