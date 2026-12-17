// Temporary UI test, run in GitHub Actions only. Removed before merge.
import { chromium } from "playwright";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve("docs");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(req.url.split("?")[0]).replace(/\/$/, "/index.html"));
  if (!file.startsWith(root) || !fs.existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
}).listen(8080);

const localConfig = fs.readFileSync("config.json", "utf8");
const browser = await chromium.launch();
const log = (...a) => console.log("UITEST", ...a);
let failures = 0;
const check = (ok, msg) => { log(ok ? "PASS" : "FAIL", msg); if (!ok) failures++; };

const pdfPage = await browser.newPage();
await pdfPage.setContent("<h1>CV de prueba</h1><p>Experiencia en recursos humanos, planillas y manejo de Excel. Atención al cliente en recepción.</p>");
fs.writeFileSync("cv-prueba.pdf", await pdfPage.pdf());
await pdfPage.close();

const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
await context.route(/(api\.github\.com\/repos\/.*\/contents\/config\.json|raw\.githubusercontent\.com\/.*\/config\.json)/, (route) =>
  route.fulfill({ status: 200, contentType: "application/json", body: localConfig }),
);
const page = await context.newPage();
page.on("pageerror", (e) => { log("PAGEERROR", e.message); failures++; });
page.on("console", (m) => m.type() === "error" && log("CONSOLE", m.text()));

const noSideScroll = async (where) => {
  const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  check(sw <= iw, `no sideways scroll on ${where} (${sw} <= ${iw})`);
};

await page.goto("http://localhost:8080/");
await page.waitForSelector(".tour .tour-box", { timeout: 15000 });
let steps = 0;
for (; steps < 20; steps++) {
  log("  step", await page.locator(".tour-step").textContent(), "-", await page.locator("#tour-title").textContent());
  const box = await page.locator(".tour-box").boundingBox();
  if (box.y < 0 || box.y + box.height > 844 || box.x < 0 || box.x + box.width > 390) { log("FAIL tour box off screen", JSON.stringify(box)); failures++; }
  const next = page.locator('.tour [data-action="next"]');
  const last = (await next.textContent()) === "Terminar";
  await next.click();
  if (last) break;
}
check(!(await page.locator(".tour").count()), `tour closes after ${steps + 1} steps`);

// Layout on a phone
const nav = await page.locator(".tabs").boundingBox();
check(nav && nav.y + nav.height <= 845 && nav.y > 700, `bottom bar at the bottom (${JSON.stringify(nav)})`);
const topbar = await page.locator(".topbar").boundingBox();
log("topbar height", topbar.height);
for (const b of await page.locator(".tabs button").all()) {
  const r = await b.boundingBox();
  check(r.height >= 44 && r.width >= 60, `nav button big enough: ${(await b.innerText()).replace(/\n/g, " ")} ${Math.round(r.width)}x${Math.round(r.height)}`);
}
await noSideScroll("MEP");
await page.uncheck("#only-relevant");
await page.mouse.wheel(0, 3000);
await page.waitForTimeout(300);
const topAfter = await page.locator(".topbar").boundingBox();
check(topAfter.y <= 1 && topAfter.y >= -1, `header stays visible when scrolling (y=${topAfter.y})`);
const lastCard = page.locator("#list .card").last();
const lastBox = await lastCard.boundingBox();
log("last card bottom vs nav top", lastBox.y + lastBox.height, (await page.locator(".tabs").boundingBox()).y);
await page.check("#only-relevant");

await page.reload();
await page.waitForTimeout(1500);
check(!(await page.locator(".tour").count()), "tour does not start again");
await page.click('.tabs [data-view="perfil"]');
await page.click("#help");
check(await page.locator(".tour .tour-box").isVisible(), `restart button opens the tour (${await page.locator("#help").textContent()})`);
check(!(await page.locator("#view-list").isHidden()), "tour switches back to the MEP list");
await page.click('.tour [data-action="close"]');

// Mi búsqueda
const before = Number(await page.locator("#count-mep").textContent());
await page.click('.tabs [data-view="perfil"]');
check(await page.locator("#searches").isVisible() && await page.locator("#view-list").isHidden(), "Mi búsqueda shows its own page");
await noSideScroll("Mi búsqueda");
log("starting list:", (await page.locator("#starting-searches li").allTextContents()).join(" | "));
log("own (empty):", (await page.locator("#own-searches li").allTextContents()).join(" | "));
log("suggestions:", (await page.locator("#job-suggestions option").evaluateAll((o) => o.map((x) => x.value))).slice(0, 8).join(" | "));
await page.fill("#new-search", "Español");
await page.click("#search-form button");
log("msg:", await page.locator("#search-msg").textContent());
await page.fill("#new-search", "español");
await page.click("#search-form button");
check((await page.locator("#search-msg").textContent()).includes("ya está"), "duplicate refused");
await page.fill("#new-search", "ab");
await page.click("#search-form button");
check((await page.locator("#search-msg").textContent()).includes("3 letras"), "too short refused");
check((await page.locator("#own-searches li").allTextContents()).join().includes("Español"), "added search listed");
const after = Number(await page.locator("#count-mep").textContent());
check(after > before, `MEP count goes up after adding Español (${before} -> ${after})`);
await page.click('.tabs [data-view="mep"]');
const badges = await page.locator("#list .card .badges").allTextContents();
check(badges.some((b) => b.includes("Lo que buscás")), `card marked: ${badges[0]}`);
log("first card:", await page.locator("#list .card .title").first().textContent());
await page.reload();
await page.waitForTimeout(1500);
check(Number(await page.locator("#count-mep").textContent()) === after, "added search kept after reload");
await page.click('.tabs [data-view="perfil"]');
await page.click('#own-searches .remove');
check(Number(await page.locator("#count-mep").textContent()) === before, "removing it restores the count");
log("own after remove:", (await page.locator("#own-searches li").allTextContents()).join(" | "));

// CV still works
await page.setInputFiles("#cv-file", "cv-prueba.pdf");
await page.waitForFunction(() => /Listo|no se encontraron|No se/.test(document.getElementById("cv-status").textContent), null, { timeout: 30000 });
check((await page.locator("#cv-status").textContent()).includes("Listo"), "CV upload works");
log("areas:", (await page.locator("#profile-areas li").allTextContents()).join(", "));

// Other tabs
for (const v of ["externo", "aplicadas"]) {
  await page.click(`.tabs [data-view="${v}"]`);
  log(v, "cards:", await page.locator("#list .card").count(), "| region hidden:", await page.locator("#region").isHidden());
  await noSideScroll(v);
}
await page.click("#refresh");
await page.waitForFunction(() => document.getElementById("refresh").textContent.includes("Listo"), null, { timeout: 15000 });
check(true, "refresh button works");
log("status:", await page.locator("#status").textContent());

// Lucide icons, no emojis
const text = await page.evaluate(() => document.body.innerText);
check(!/[\u2190-\u2BFF]|[\u{1F000}-\u{1FFFF}]/u.test(text), "no emoji or symbol characters in the page text");
for (const sel of ["#help", "#refresh", '.tabs [data-view="mep"]', '.tabs [data-view="externo"]', '.tabs [data-view="aplicadas"]', '.tabs [data-view="perfil"]']) {
  const r = await page.locator(`${sel} svg.i`).first().boundingBox();
  check(r && r.width >= 14 && r.height >= 14, `icon shows in ${sel} (${r && Math.round(r.width)}px)`);
}
log("refresh label:", (await page.locator("#refresh").innerText()).trim());
await page.click('.tabs [data-view="perfil"]');
await page.fill("#new-search", "Matemáticas");
await page.click("#search-form button");
const xr = await page.locator("#own-searches .remove svg.i").boundingBox();
check(xr && xr.width >= 12, "remove (x) icon shows");
const up = await page.locator(".upload svg.i").boundingBox();
check(up && up.width >= 14, "upload icon shows");

// "¿Cómo funciona?" and ntfy
await page.click('.tabs [data-view="mep"]');
check(await page.locator("#how").isVisible(), "how panel visible on main page");
await page.click("#how summary");
const howText = await page.locator("#how").innerText();
check(howText.includes("7:23") && howText.includes("MEP"), "how panel opens with text");
check((await page.locator("#how-mep-link").getAttribute("href")).startsWith("https://apps.mep.go.cr"), "MEP link set");
await noSideScroll("how open");
await page.click('.tabs [data-view="perfil"]');
const topic = await page.locator("#ntfy-topic").textContent();
check(topic.startsWith("vacantes-mariana-") && await page.locator("#alerts").isVisible(), `ntfy steps shown (${topic})`);
await context.grantPermissions(["clipboard-read", "clipboard-write"]);
await page.click("#copy-topic");
log("copy label:", await page.locator("#copy-topic span").textContent());
await noSideScroll("Mi búsqueda with avisos");

await browser.close();
server.close();
log(failures ? `${failures} FAILURES` : "ALL PASSED");
process.exit(failures ? 1 : 0);
