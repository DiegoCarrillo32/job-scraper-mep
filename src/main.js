// One check of the MEP portal (run by GitHub Actions): scrape and update data/mep.json.
// Set DRY_RUN=1 to print the result without writing the file.

const { chromium } = require("playwright");
const { loadConfig } = require("./config");
const { scrapeMepJobs } = require("./scraper");
const { readJobsFile, buildJobsFile, writeJobsFile } = require("./jobsFile");

async function main() {
  const config = loadConfig();
  const scraped = await scrapeMepJobs(config.portalUrl, () => chromium.launch());

  const previous = readJobsFile();
  const { changed, file } = buildJobsFile(previous, scraped, new Date());

  const known = new Set(previous.jobs.map((j) => j.id));
  const added = file.jobs.filter((j) => !known.has(j.id));
  console.log(`${file.jobs.length} vacantes, ${added.length} nuevas`);
  for (const j of added) console.log(`  nueva ${j.id} ${j.position} / ${j.specialty} – ${j.school}`);

  if (!changed) return console.log("Sin cambios.");
  if (process.env.DRY_RUN === "1") return console.log("DRY_RUN: no se guarda.");
  writeJobsFile(file);
  console.log("data/mep.json actualizado.");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
