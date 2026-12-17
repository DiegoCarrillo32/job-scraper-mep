// Sends a phone notification (ntfy.sh, free, no account) for new jobs that fit Mariana.
//
//   node scripts/notify.mjs data/mep.json HEAD        before committing a new data/mep.json
//   node scripts/notify.mjs data/externos.json HEAD~1  after a push that changed data/externos.json
//
// Compares the file now with the same file at <git ref> and notifies the new ones:
// MEP vacancies only when they fit (config.json "requested" list or the CV areas in
// "defaultAreas"); external offers always, because they are already chosen for her CV.
// Mariana subscribes to config.json "ntfyTopic" in the ntfy app (see the page, "Mi búsqueda").
// Never fails the workflow: a notification that can't be sent is only logged.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { classify } from "../docs/js/matching.js";

const NTFY_URL = "https://ntfy.sh/";
const MAX_SINGLE = 3; // more new jobs than this at once -> one summary notification

const [file, ref] = process.argv.slice(2);
const config = JSON.parse(readFileSync("config.json", "utf8"));

function jobsAt(gitRef) {
  try {
    return JSON.parse(execFileSync("git", ["show", `${gitRef}:${file}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })).jobs;
  } catch {
    return null; // file didn't exist there: don't notify everything at once
  }
}

function newJobs() {
  const before = jobsAt(ref);
  if (!before) return [];
  const known = new Set(before.map((j) => j.id ?? j.vacancy));
  const now = JSON.parse(readFileSync(file, "utf8")).jobs.filter((j) => !known.has(j.id ?? j.vacancy));
  if (!file.includes("mep")) return now.map((j) => ({ title: j.title, text: [j.company, j.location].filter(Boolean).join(" · ") }));
  return now
    .filter((j) => classify(j, config, config.defaultAreas, []) !== "other")
    .map((j) => ({
      title: j.specialty && !j.specialty.startsWith("Sin Especialidad") ? j.specialty : j.position,
      text: [j.school, j.region].filter(Boolean).join(" · "),
    }));
}

function messages(jobs) {
  const where = file.includes("mep") ? "del MEP" : "fuera del MEP";
  if (jobs.length <= MAX_SINGLE) return jobs.map((j) => ({ title: `Nueva vacante ${where}: ${j.title}`, message: j.text || j.title }));
  const list = jobs.slice(0, 5).map((j) => `- ${j.title}`).join("\n");
  const more = jobs.length > 5 ? `\ny ${jobs.length - 5} más` : "";
  return [{ title: `${jobs.length} vacantes nuevas ${where} para vos`, message: list + more }];
}

async function main() {
  if (!config.ntfyTopic) return;
  const jobs = newJobs();
  console.log(`Avisos: ${jobs.length} nuevas que encajan en ${file}`);
  for (const m of messages(jobs)) {
    try {
      const res = await fetch(NTFY_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: config.ntfyTopic, click: config.pageUrl, ...m }),
      });
      console.log(`  ${res.status} ${m.title}`);
    } catch (err) {
      console.log(`  no se pudo avisar: ${err.message}`);
    }
  }
}

await main();
