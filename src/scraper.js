// Reads every vacancy listed on the MEP portal.
//
// The portal is a Blazor Server app: there is no JSON API. The page talks to
// the server over a websocket, and each time a region is picked the server
// sends back the new table. So we drive a real (headless) browser, pick each
// region, wait until the server stops sending updates, and read the table.
//
// This file only collects data. Deciding which vacancies suit Mariana happens
// in the page (docs/js/matching.js), so the page and the live check agree.

const REGION_SELECT = "#regionalSelect";
const QUIET_MS = 1500; // no websocket traffic for this long = table finished rendering
const TIMEOUT_MS = 20_000;

/**
 * @param {string} portalUrl
 * @param {() => Promise<import("playwright-core").Browser>} launchBrowser
 *   GitHub Actions passes Playwright's own Chromium; the Vercel function passes @sparticuz/chromium.
 * @returns {Promise<Array<{vacancy:string, region:string, position:string, specialty:string,
 *   school:string, lessons:string, startsOn:string, endsOn:string}>>}
 */
async function scrapeMepJobs(portalUrl, launchBrowser) {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage({ locale: "es-CR" });
    const server = trackServerUpdates(page);

    await page.goto(portalUrl, { waitUntil: "domcontentloaded" });
    await server.waitUntilQuiet(0); // live connection is up and the first render is done

    const regions = await listRegions(page);
    console.log(`Regiones con vacantes: ${regions.length}`);

    const byVacancy = new Map();
    for (const region of regions) {
      const rows = await readRegion(page, server, region);
      console.log(`  ${region.name}: ${rows.length}`);
      for (const row of rows) byVacancy.set(row.vacancy, row);
    }
    return [...byVacancy.values()];
  } finally {
    await browser.close();
  }
}

/** Remembers when the server last sent something over the Blazor websocket. */
function trackServerUpdates(page) {
  let lastUpdateAt = 0;
  page.on("websocket", (ws) => ws.on("framereceived", () => (lastUpdateAt = Date.now())));

  return {
    /** Waits for an update after `since`, then for QUIET_MS of silence. */
    async waitUntilQuiet(since) {
      const deadline = Date.now() + TIMEOUT_MS;
      while (Date.now() < deadline) {
        if (lastUpdateAt > since && Date.now() - lastUpdateAt >= QUIET_MS) return;
        await page.waitForTimeout(100);
      }
      throw new Error("El portal del MEP no respondió a tiempo");
    },
  };
}

async function listRegions(page) {
  return page.$$eval(`${REGION_SELECT} option`, (options) =>
    options
      .filter((o) => o.value !== "")
      .map((o) => ({ id: o.value, name: o.textContent.trim() })),
  );
}

async function readRegion(page, server, region) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const pickedAt = Date.now();
    await page.selectOption(REGION_SELECT, region.id);
    try {
      await server.waitUntilQuiet(pickedAt);
      return await readTable(page);
    } catch (err) {
      console.warn(`  ${region.name}: intento ${attempt} falló (${err.message})`);
    }
  }
  throw new Error(`No se pudo leer la región ${region.name}`);
}

/** Each <td> has a data-label with its column name, e.g. data-label="Especialidad". */
async function readTable(page) {
  const rows = await page.$$eval("tbody tr", (trs) =>
    trs.map((tr) =>
      Object.fromEntries(
        [...tr.querySelectorAll("td[data-label]")].map((td) => [td.dataset.label, td.innerText.trim()]),
      ),
    ),
  );
  return rows
    .filter((row) => row["Vacante"])
    .map((row) => ({
      vacancy: row["Vacante"],
      region: row["Dirección Regional"] || "",
      position: row["Clase de Puesto"] || "",
      specialty: row["Especialidad"] || "",
      school: row["Institución"] || "",
      lessons: row["Lecciones"] || "",
      startsOn: row["Rige"] || "",
      endsOn: row["Vence"] || "",
    }));
}

module.exports = { scrapeMepJobs };
