// Reads the public job list of ane.cr (Agencia Nacional de Empleo, now called Brete)
// and keeps in data/ane.json the offers that fit Mariana's CV.
//
//   node scripts/ane.mjs              scan and write data/ane.json
//   DRY_RUN=1 node scripts/ane.mjs    scan and only print what it found
//
// The list (https://www.ane.cr/Puesto) is public; only an offer's details need an
// account there. It shows 10 offers per page, newest first. We go through every
// work area (Cat) in the provinces of config.json "ane.provincias", so each offer
// gets its area and a link to that short, filtered list, and then the whole province
// for the offers without an area (those link to the province's list). An offer is kept when its
// title or occupation fits any CV area in "profileAreas" or a job in "requested"
// (docs/js/matching.js); the page then shows the ones for her active areas.
// Offers that are no longer listed are dropped. If any page fails, nothing is written.

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { classifyText } from "../docs/js/matching.js";

const FILE = "data/ane.json";
const PAGE_DELAY_MS = 300; // be gentle with their server
const MAX_PAGES = 60; // per area and province, a safety stop
const USER_AGENT = "Mozilla/5.0 (compatible; job-scraper-mep; +https://github.com/DiegoCarrillo32/job-scraper-mep)";

const config = JSON.parse(readFileSync("config.json", "utf8"));
const { url: listUrl, provincias } = config.ane;
const allAreas = config.profileAreas.map((a) => a.label);

// The work areas of ane.cr's search form ("Cat" in the address).
const AREAS = {
  "Administración, mercadeo y apoyo administrativo": 1, "Agricultura, ganadería, silvicultura y pesca": 2,
  "Arte, entretenimiento, deportes y recreación": 3, "Artes gráficas y publicidad": 4, "Comunicación colectiva": 5,
  "Construcción, mantenimiento de edificios": 6, "Dirección y gerencia": 7, "Educación": 8,
  "Electricidad, electrónica y telecomunicaciones": 9, "Gestión ambiental y medio ambiente": 10, "Industria alimentaria": 11,
  "Madera, plástico y otros materiales": 12, "Mecánica": 13, "Metal mecánica y metalurgia": 14, "Producción industrial": 15,
  "Profesionales y científicos": 16, "Química, laboratorio": 17, "Salud y seguridad ocupacional": 18, "Seguridad": 19,
  "Servicios de limpieza": 20, "Servicios de salud": 21, "Servicios financieros, contables y de seguros": 22,
  "Servicios legales": 23, "Servicios de tratamiento de belleza": 24, "Supervisores y operarios": 25,
  "Tecnología de la información y las comunicaciones": 26, "Textil, confección y piel": 27,
  "Transporte, conductores y almacenamiento": 28, "Turismo, hotelería y restaurantes": 29, "Venta de bienes y servicios, comercio": 30,
};

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function decode(html) {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** "Publicado el jueves, 17 de diciembre del 2026" -> "2026-12-17" */
function parseDate(text) {
  const m = /(\d{1,2}) de (\w+) del? (\d{4})/i.exec(text);
  const month = m && MONTHS.indexOf(m[2].toLowerCase().replace("setiembre", "septiembre"));
  if (!m || month < 0) return null;
  return `${m[3]}-${String(month + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

/** The offers on one list page. */
export function parseListPage(html) {
  // An area with no offers shows the search form but no "Resultados encontrados".
  const noResults = html.includes('id="form-busqueda"') && !html.includes('class="job-listing"');
  const total = Number(/Resultados encontrados:\s*(\d+)/.exec(html)?.[1] ?? (noResults ? 0 : NaN));
  const blocks = html.split('<div class="job-listing">').slice(1);
  const jobs = blocks.map((block) => {
    const pick = (re) => decode(re.exec(block)?.[1] ?? "");
    const descriptions = [...block.matchAll(/<h4 class="job-listing-description">([\s\S]*?)<\/h4>/g)].map((m) => decode(m[1]));
    return {
      company: pick(/<h4 class="job-listing-company[^"]*">([\s\S]*?)<\/h4>/),
      title: pick(/<h3 class="job-listing-title[^"]*">([\s\S]*?)<\/h3>/),
      occupation: descriptions.find((d) => !d.startsWith("Plazas:")) || "",
      slots: Number(descriptions.find((d) => d.startsWith("Plazas:"))?.replace(/\D/g, "")) || null,
      publishedOn: parseDate(pick(/<small class="job-listing-description">([\s\S]*?)<\/small>/)),
      locations: [...block.matchAll(/<li>\s*<i class="icon-material-outline-add-location"><\/i>([\s\S]*?)<\/li>/g)].map((m) => decode(m[1])),
    };
  });
  return { total, jobs };
}

async function fetchPage(params, page) {
  const url = `${listUrl}?${new URLSearchParams({ ...params, ...(page > 1 ? { Pagina: page } : {}) })}`;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, "Accept-Language": "es-CR,es" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const parsed = parseListPage(await res.text());
      if (Number.isNaN(parsed.total)) throw new Error("la página no tiene la lista de empleos");
      return parsed;
    } catch (err) {
      if (attempt >= 3) throw new Error(`${url}: ${err.message}`);
      await sleep(2000 * attempt);
    }
  }
}

/** Every offer in one area and province. */
async function scanList(params) {
  const jobs = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { total, jobs: found } = await fetchPage(params, page);
    jobs.push(...found);
    await sleep(PAGE_DELAY_MS);
    if (!found.length || jobs.length >= total) break;
  }
  return jobs;
}

function idOf(job) {
  const key = [job.company, job.title, job.occupation, job.publishedOn, ...job.locations].join("|");
  return createHash("sha1").update(key).digest("hex").slice(0, 12);
}

async function main() {
  const previous = (() => {
    try {
      return JSON.parse(readFileSync(FILE, "utf8")).jobs;
    } catch {
      return [];
    }
  })();
  const firstSeen = new Map(previous.map((j) => [j.id, j.firstSeen]));
  const now = new Date().toISOString();

  const kept = new Map();
  const seen = new Set();
  for (const [province, prov] of Object.entries(provincias)) {
    // Each area first (so offers get their area and a short list to link to), then the
    // whole province, which also has the offers that ane.cr didn't put in any area.
    const lists = [...Object.entries(AREAS).map(([area, cat]) => [area, { Prov: prov, Cat: cat }]), ["", { Prov: prov }]];
    for (const [area, params] of lists) {
      for (const job of await scanList(params)) {
        seen.add(idOf(job));
        const text = `${job.title} ${job.occupation}`;
        if (classifyText(text, config, allAreas, []) === "other") continue;
        const id = idOf(job);
        if (kept.has(id)) continue;
        kept.set(id, {
          id,
          ...job,
          province,
          area: area || null,
          url: `${listUrl}?${new URLSearchParams(params)}`,
          firstSeen: firstSeen.get(id) || now,
        });
      }
    }
  }

  const jobs = [...kept.values()].sort((a, b) => (b.publishedOn || "").localeCompare(a.publishedOn || "") || a.title.localeCompare(b.title));
  console.log(`ane.cr: ${seen.size} ofertas revisadas, ${jobs.length} encajan con el CV`);
  if (process.env.DRY_RUN) {
    for (const j of jobs.slice(0, 40)) console.log(`  ${j.publishedOn} | ${j.title} | ${j.occupation} | ${j.company} | ${j.locations.join("; ")} | ${j.area}`);
    return;
  }
  const sameJobs = JSON.stringify(previous.map((j) => j.id).sort()) === JSON.stringify(jobs.map((j) => j.id).sort());
  if (sameJobs) return console.log("Sin cambios");
  writeFileSync(FILE, JSON.stringify({ updatedAt: now, jobs }, null, 2) + "\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    await main();
  } catch (err) {
    console.error(`No se pudo revisar ane.cr (los datos anteriores se mantienen): ${err.message}`);
    process.exitCode = 1;
  }
}
