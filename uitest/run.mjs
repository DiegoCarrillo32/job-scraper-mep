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

// A small PDF CV made on the fly (no personal data).
const pdfPage = await browser.newPage();
await pdfPage.setContent("<h1>CV de prueba</h1><p>Experiencia en recursos humanos, planillas y manejo de Excel. Atención al cliente en recepción.</p>");
fs.writeFileSync("cv-prueba.pdf", await pdfPage.pdf());
await pdfPage.close();

const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
// The page reads config.json from main; serve this branch's copy instead.
await context.route(/(api\.github\.com\/repos\/.*\/contents\/config\.json|raw\.githubusercontent\.com\/.*\/config\.json)/, (route) =>
  route.fulfill({ status: 200, contentType: "application/json", body: localConfig }),
);
const page = await context.newPage();
page.on("pageerror", (e) => { log("PAGEERROR", e.message); failures++; });
page.on("console", (m) => m.type() === "error" && log("CONSOLE", m.text()));

await page.goto("http://localhost:8080/");
await page.waitForSelector(".tour .tour-box", { timeout: 15000 });
check(true, "tour starts on first visit");
let steps = 0;
for (; steps < 20; steps++) {
  const label = await page.locator(".tour-step").textContent();
  const title = await page.locator("#tour-title").textContent();
  log("  step", label, "-", title);
  const next = page.locator('.tour [data-action="next"]');
  const last = (await next.textContent()) === "Terminar";
  await next.click();
  if (last) break;
}
check(!(await page.locator(".tour").count()), `tour closes after ${steps + 1} steps`);

await page.reload();
await page.waitForSelector("#list .card, #list p", { timeout: 15000 });
await page.waitForTimeout(1000);
check(!(await page.locator(".tour").count()), "tour does not start again on second visit");
check((await page.locator("#help").textContent()).includes("tour"), `restart button label: ${await page.locator("#help").textContent()}`);
await page.click("#help");
check(await page.locator(".tour .tour-box").isVisible(), "restart button opens the tour");
await page.click('.tour [data-action="close"]');
check(!(await page.locator(".tour").count()), "Salir closes the tour");

log("status before:", await page.locator("#status").textContent());
log("counts:", await page.locator("#count-mep").textContent(), await page.locator("#count-externo").textContent());
await page.click("#refresh");
await page.waitForFunction(() => document.getElementById("refresh").textContent.includes("Listo"), null, { timeout: 15000 });
check(true, "refresh button finishes (no Vercel URL -> re-reads data)");
log("status after:", await page.locator("#status").textContent());

await page.locator("#profile summary").click();
log("areas before:", (await page.locator("#profile-areas li").allTextContents()).join(", "));
await page.setInputFiles("#cv-file", "cv-prueba.pdf");
await page.waitForFunction(() => /Listo|no se encontraron|No se/.test(document.getElementById("cv-status").textContent), null, { timeout: 30000 });
const cvStatus = await page.locator("#cv-status").textContent();
check(cvStatus.includes("Listo"), `CV status: ${cvStatus}`);
const areas = await page.locator("#profile-areas li").allTextContents();
log("areas after:", areas.join(", "));
check(areas.includes("Recursos humanos") && !areas.includes("Conducción"), "areas come from the uploaded CV");
log("source:", await page.locator("#profile-source").textContent());
const stored = await page.evaluate(() => localStorage.getItem("perfil-cv"));
check(stored && !stored.includes("Experiencia en"), `only areas stored: ${stored}`);
log("cards shown:", await page.locator("#list .card").count());

await page.click("#forget-cv");
log("areas after forget:", (await page.locator("#profile-areas li").allTextContents()).join(", "));

await browser.close();
server.close();
log(failures ? `${failures} FAILURES` : "ALL PASSED");
process.exit(failures ? 1 : 0);
