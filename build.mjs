// Składa src/montaz.html + three.js r128 (z OrbitControls) w jeden plik:
// - dist/montaz.html — do wysłania plikiem, działa z file:// i bez internetu;
// - docs/ — wersja aplikacji (PWA) dla GitHub Pages: index.html z manifestem, sw.js (praca bez internetu, „Udostępnij”), ikony.
// three.js bierzemy z vendor/ (kopia z node_modules Projektanta Kuchni 3D, ta sama wersja 0.128.0).
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const root = dirname(fileURLToPath(import.meta.url));
const three = ["three.min.js", "OrbitControls.js"].map((f) => readFileSync(join(root, "vendor", f), "utf8")).join("\n");
const html = readFileSync(join(root, "src", "montaz.html"), "utf8");
if (!html.includes("<script>/*THREE*/</script>") || !html.includes("<!--PWA-->")) throw new Error("brak miejsca na three.js / PWA w src/montaz.html");
// </script> w bibliotece przerwałby znacznik — zabezpieczenie
const page = html.replace("<script>/*THREE*/</script>", () => "<script>\n" + three.replace(/<\/script/gi, "<\\/script") + "\n</script>");

mkdirSync(join(root, "dist"), { recursive: true });
const file = page.replace("<!--PWA-->\n", "");
writeFileSync(join(root, "dist", "montaz.html"), file);
console.log("dist/montaz.html: " + (file.length / 1024).toFixed(1) + " KB");

const web = join(root, "docs"), pwa = join(root, "pwa");
mkdirSync(web, { recursive: true });
const app = page.replace("<!--PWA-->", '<link rel="manifest" href="manifest.webmanifest">\n<link rel="apple-touch-icon" href="ikona-180.png">\n' +
  '<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-title" content="Montaż">');
writeFileSync(join(web, "index.html"), app);
const icons = ["ikona-180.png", "ikona-192.png", "ikona-512.png", "ikona-maskable-512.png", "manifest.webmanifest"];
icons.forEach((f) => copyFileSync(join(pwa, f), join(web, f)));
// wersja pamięci podręcznej = skrót zawartości — każda zmiana strony podmienia ją w zainstalowanych aplikacjach
const ver = createHash("sha1").update(app).update(readFileSync(join(pwa, "sw.js"))).update(icons.map((f) => readFileSync(join(pwa, f))).join("")).digest("hex").slice(0, 10);
writeFileSync(join(web, "sw.js"), readFileSync(join(pwa, "sw.js"), "utf8").replace("/*WERSJA*/", ver));
writeFileSync(join(web, ".nojekyll"), "");
console.log("docs/ (GitHub Pages): index.html " + (app.length / 1024).toFixed(1) + " KB, wersja " + ver);
