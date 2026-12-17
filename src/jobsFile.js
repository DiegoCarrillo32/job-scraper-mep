// data/mep.json: the vacancies currently on the portal. The web page reads it.
// A vacancy keeps its `firstSeen` date across runs, so the page can mark new ones.

const fs = require("fs");
const { PATHS } = require("./config");

function readJobsFile() {
  if (!fs.existsSync(PATHS.mepJobs)) return { updatedAt: null, jobs: [] };
  return JSON.parse(fs.readFileSync(PATHS.mepJobs, "utf8"));
}

/** Builds the new file contents from the scraped jobs and the previous file. */
function buildJobsFile(previous, scrapedJobs, classify, now) {
  const firstSeenById = new Map(previous.jobs.map((j) => [j.id, j.firstSeen]));

  const jobs = scrapedJobs
    .map((job) => ({
      id: job.vacancy,
      ...job,
      match: classify(job),
      firstSeen: firstSeenById.get(job.vacancy) || now.toISOString(),
    }))
    .sort((a, b) => b.firstSeen.localeCompare(a.firstSeen) || a.id.localeCompare(b.id));

  const changed = JSON.stringify(jobs) !== JSON.stringify(previous.jobs);
  return { changed, file: { updatedAt: changed ? now.toISOString() : previous.updatedAt, jobs } };
}

function writeJobsFile(file) {
  fs.writeFileSync(PATHS.mepJobs, JSON.stringify(file, null, 2) + "\n");
}

module.exports = { readJobsFile, buildJobsFile, writeJobsFile };
