// Ikony aplikacji (pwa/ikona-*.png) z rysunku SVG poniżej — Chrome bez okna z Playwrighta Projektanta.
// Użycie: node tools/ikony.mjs (wystarczy raz; wynik jest w repo)
import { createRequire } from "node:module";
import { join } from "node:path";
import { PROJEKTANT } from "./paczka-z-projektu.mjs";

const out = join(import.meta.dirname, "..", "pwa");
// szafka z dwoma frontami i uchwytami; maskable = ten sam rysunek mniejszy (strefa bezpieczna Androida, 80%)
const svg = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<rect width="512" height="512" rx="${pad ? 0 : 110}" fill="#c8661e"/>
<g transform="translate(256 262) scale(${pad ? 0.72 : 1}) translate(-256 -262)" fill="none" stroke="#fff" stroke-width="26" stroke-linejoin="round">
<rect x="126" y="110" width="260" height="290" rx="14"/><path d="M256 110v290M126 400v34M386 400v34"/>
<path d="M226 230v50M286 230v50" stroke-linecap="round"/></g></svg>`;
const { chromium } = createRequire(join(PROJEKTANT, "package.json"))("playwright");
const b = await chromium.launch({ channel: "chrome" });
const p = await b.newPage();
for (const [name, size, pad] of [["ikona-192", 192, 0], ["ikona-512", 512, 0], ["ikona-180", 180, 1], ["ikona-maskable-512", 512, 1]]) {
  await p.setViewportSize({ width: size, height: size });
  await p.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>` + svg(pad));
  await p.screenshot({ path: join(out, name + ".png"), omitBackground: true });
}
await b.close();
console.log("ikony w " + out);
