// Robi paczkę dla montażysty z pliku projektu Projektanta Kuchni 3D (bez klikania): otwiera jego dist/index.html w Chrome bez okna,
// wczytuje projekt (Import .json), otwiera Karty montażowe i klika „Paczka dla montażysty”.
// Użycie: node tools/paczka-z-projektu.mjs <projekt.json> [wynik.json]
// PROJEKTANT = folder projektanta (domyślnie ..\projektant-kuchni-3d obok tego folderu); Playwright bierzemy z jego node_modules.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const PROJEKTANT = process.env.PROJEKTANT || resolve(here, "..", "..", "projektant-kuchni-3d");

// Projektant z wczytanym projektem i otwartym oknem Karty montażowe szafek → {ctx, page}
export async function projektant(projFile, browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const three = readFileSync(join(PROJEKTANT, "node_modules/three/build/three.min.js"), "utf8");
  await ctx.route("https://cdnjs.cloudflare.com/**", (r) => r.fulfill({ contentType: "application/javascript", body: three }));
  await ctx.addInitScript(() => {
    window.__downloads = [];
    const downloads = { save: async (r) => { window.__downloads.push(r); return { status: "saved" }; } };
    window.claude = { use: async (n) => (n === "downloads" ? downloads : null) };
  });
  const page = await ctx.newPage();
  // przez http (nie file://), żeby Projektant wczytał zdjęcia dekorów z tekstury/ — inaczej paczka ma tylko tekstury rysowane
  await ctx.route("http://projektant.localhost/**", (r) => {
    const p = decodeURIComponent(new URL(r.request().url()).pathname), tx = p.match(/^\/tekstury\/([^/\\]+\.webp)$/);
    if (tx && existsSync(join(PROJEKTANT, "tekstury", tx[1]))) return r.fulfill({ contentType: "image/webp", body: readFileSync(join(PROJEKTANT, "tekstury", tx[1])) });
    if (p === "/") return r.fulfill({ contentType: "text/html; charset=utf-8", body: readFileSync(join(PROJEKTANT, "dist/index.html")) });
    return r.fulfill({ status: 404, body: "" });
  });
  await page.goto("http://projektant.localhost/");
  await page.waitForSelector("#nwSkip", { state: "visible", timeout: 30000 }).then(() => page.click("#nwSkip")).catch(() => {});
  const o = JSON.parse(readFileSync(projFile, "utf8"));
  await page.setInputFiles("#pjFile", { name: "p.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ state: o.state || o })) });
  await page.waitForTimeout(1500);
  await page.click('.toolbar [data-cmd="cards"]');
  return { ctx, page };
}

export async function paczka(projFile, browser) {
  const require = createRequire(join(PROJEKTANT, "package.json"));
  const own = !browser;
  if (own) browser = await require("playwright").chromium.launch({ channel: "chrome" });
  const { ctx, page } = await projektant(projFile, browser);
  await page.click("#cdPack");
  await page.waitForFunction(() => window.__downloads.some((d) => d.filename.endsWith("montaż.json")), null, { timeout: 60000 });
  const d = await page.evaluate(() => window.__downloads.filter((x) => x.filename.endsWith("montaż.json")).at(-1));
  await ctx.close();
  if (own) await browser.close();
  return d;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [src, dst] = process.argv.slice(2);
  if (!src) { console.log("Użycie: node tools/paczka-z-projektu.mjs <projekt.json> [wynik.json]"); process.exit(1); }
  const d = await paczka(src);
  const out = dst || join(here, "..", "paczki", d.filename);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, d.data);
  console.log("Zapisano " + out + " (" + Math.round(d.data.length / 1024) + " KB)");
}
