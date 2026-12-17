// One check of the MEP portal: scrape, classify, and update data/mep.json.
// Set DRY_RUN=1 to print the result without writing the file.

const { loadConfig } = require("./config");
const { scrapeMepJobs } = require("./scraper");
const { classify } = require("./matching");
const { readJobsFile, buildJobsFile, writeJobsFile } = require("./jobsFile");

async function main() {
  const config = loadConfig();
  const scraped = await scrapeMepJobs(config.portalUrl);

  const previous = readJobsFile();
  const { changed, file } = buildJobsFile(previous, scraped, (job) => classify(job, config), new Date());

  const known = new Set(previous.jobs.map((j) => j.id));
  const added = file.jobs.filter((j) => !known.has(j.id));
  const count = (m) => file.jobs.filter((j) => j.match === m).length;
  console.log(
    `${file.jobs.length} vacantes (${count("requested")} solicitadas, ${count("related")} relacionadas), ${added.length} nuevas`,
  );
  for (const j of added) console.log(`  nueva [${j.match}] ${j.id} ${j.specialty} – ${j.school}`);

  if (!changed) return console.log("Sin cambios.");
  if (process.env.DRY_RUN === "1") return console.log("DRY_RUN: no se guarda.");
  writeJobsFile({ portalUrl: config.portalUrl, ...file });
  console.log("data/mep.json actualizado.");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
