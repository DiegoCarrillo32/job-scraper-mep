// "Ya apliqué": saved in Mariana's browser, with a copy of the job so it still
// shows after the offer is taken down.

import { load, save } from "./storage.js";

const KEY = "vacantes-aplicadas";
let applied = load(KEY, {});

export function isApplied(key) {
  return Boolean(applied[key]);
}

export function appliedAt(key) {
  return applied[key]?.at;
}

export function toggleApplied(job) {
  if (applied[job.key]) delete applied[job.key];
  else {
    const { key, source, title, subtitle, place, details, applyUrl, since } = job;
    applied[job.key] = { at: new Date().toISOString(), job: { key, source, title, subtitle, place, details, applyUrl, since } };
  }
  save(KEY, applied);
}

/** Newest first. Uses the current job if it's still published, else the saved copy. */
export function appliedJobs(currentJobs) {
  const current = new Map(currentJobs.map((j) => [j.key, j]));
  return Object.entries(applied)
    .sort((a, b) => b[1].at.localeCompare(a[1].at))
    .map(([key, saved]) => current.get(key) || { ...saved.job, gone: true });
}

export function appliedCount() {
  return Object.keys(applied).length;
}
