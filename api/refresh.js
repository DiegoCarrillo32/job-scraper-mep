// Vercel function: checks the MEP portal right now and returns what it finds.
// Used by the "Revisar el MEP ahora" button on the page. It saves nothing:
// GitHub Actions keeps data/mep.json up to date on its own.
//
// Abuse protection: the CDN caches the answer for 60 s and query strings are
// rejected, so the portal is checked at most about once a minute however often
// the button is pressed.

const { chromium: playwright } = require("playwright-core");
const { loadConfig } = require("../src/config");
const { scrapeMepJobs } = require("../src/scraper");

const ALLOWED_ORIGIN = "https://diegocarrillo32.github.io";

async function launchBrowser() {
  const { default: chromium } = await import("@sparticuz/chromium");
  return playwright.launch({ args: chromium.args, executablePath: await chromium.executablePath() });
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", ALLOWED_ORIGIN);
  if (req.method !== "GET") return res.status(405).json({ error: "Solo GET" });
  if (req.url.includes("?")) return res.status(400).json({ error: "Sin parámetros" });

  try {
    const jobs = await scrapeMepJobs(loadConfig().portalUrl, launchBrowser);
    res.setHeader("Cache-Control", "public, s-maxage=60");
    res.status(200).json({ checkedAt: new Date().toISOString(), jobs });
  } catch (err) {
    console.error(err);
    res.setHeader("Cache-Control", "no-store");
    res.status(502).json({ error: "No se pudo revisar el portal del MEP" });
  }
};
