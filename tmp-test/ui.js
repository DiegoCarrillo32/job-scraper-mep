const { chromium } = require("playwright");
const path = require("path");
const docs = require("path").join(__dirname,"..","docs");
const now = Date.now();
const mep = { updatedAt: new Date(now - 5*60000).toISOString(), portalUrl: "https://apps.mep.go.cr/formulario?shem=rimspwouoe", jobs: [
  { id: "1", vacancy: "1", region: "Direc. Regional Educacion San Carlos", position: "Oficinista De Servicio Civil 1", specialty: "Labores Varias De Oficina", school: "Liceo San Carlos", lessons: "0", startsOn: "01/02/2027", endsOn: "31/01/2028", match: "requested", firstSeen: new Date(now-3600e3).toISOString() },
  { id: "2", vacancy: "2", region: "Direc. Regional Educacion Limon", position: "Profesor De Enseñanza Media", specialty: "Matemáticas", school: "Liceo De Venecia", lessons: "8", startsOn: "01/02/2027", endsOn: "31/01/2028", match: "other", firstSeen: new Date(now-3*86400e3).toISOString() },
  { id: "3", vacancy: "3", region: "Direc. Regional Educacion Occidente", position: "Auxiliar Administrativo", specialty: "Sin Especialidad", school: "Escuela X", lessons: "0", startsOn: "01/02/2027", endsOn: "31/01/2028", match: "related", firstSeen: new Date(now-3*86400e3).toISOString() } ] };
const ext = { jobs: [ { id: "elempleo-1", title: "Asistente administrativa", company: "Empresa Y", location: "Alajuela", url: "https://example.com/oferta", source: "elempleo.com", addedAt: new Date(now-2*3600e3).toISOString() } ] };
(async () => {
  const browser = await chromium.launch({  });
  const page = await browser.newPage({ viewport: { width: 390, height: 1000 } });
  page.on("pageerror", e => console.log("PAGEERROR", e.message));
  page.on("console", m => console.log("CONSOLE", m.text()));
  await page.route("https://api.github.com/**", r => r.fulfill({ json: r.request().url().includes("mep.json") ? mep : ext, headers: { ETag: "x" } }));
  await page.route("http://site/**", r => r.fulfill({ path: path.join(docs, new URL(r.request().url()).pathname.replace(/^\/$/, "/index.html")) }));
  await page.goto("http://site/");
  await page.waitForSelector(".card");
  console.log("MEP relevant:", await page.$$eval(".card .title", e => e.map(x => x.textContent)));
  await page.screenshot({ path: "tmp-test/mep.png", fullPage: true });
  await page.uncheck("#only-relevant");
  console.log("MEP all:", JSON.stringify(await page.$$eval(".card .title", e => e.map(x => x.textContent))));
  await page.click(".card .toggle-applied");
  await page.click('[data-view="externo"]');
  console.log("Ext:", await page.$$eval(".card .title", e => e.map(x => x.textContent)));
  await page.click('[data-view="aplicadas"]');
  await page.screenshot({ path: "tmp-test/applied.png", fullPage: true });
  console.log("Applied:", await page.$$eval(".card", e => e.map(x => x.innerText.replace(/\s+/g," ").slice(0,140))));
  console.log("counts", await page.$$eval(".count", e => e.map(x => x.textContent)));
  await browser.close();
})();
