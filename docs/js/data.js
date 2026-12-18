// Loads the data files from the repo, and asks the Vercel function for a live check.

import { REPO, BRANCH } from "./settings.js";

const etags = {};
const cache = {};

/** Reads a JSON file from the repo. GitHub API first (always fresh), raw file as fallback. */
export async function fetchRepoJson(path) {
  try {
    const headers = { Accept: "application/vnd.github.raw+json" };
    if (etags[path]) headers["If-None-Match"] = etags[path]; // a 304 doesn't use up GitHub's rate limit
    const res = await fetch(`https://api.github.com/repos/${REPO}/contents/${path}?ref=${BRANCH}`, { headers });
    if (res.status === 304) return cache[path];
    if (!res.ok) throw new Error(res.status);
    etags[path] = res.headers.get("ETag");
    return (cache[path] = await res.json());
  } catch {
    const res = await fetch(`https://raw.githubusercontent.com/${REPO}/${BRANCH}/${path}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`No se pudo cargar ${path}`);
    return (cache[path] = await res.json());
  }
}

export async function loadAll() {
  const [config, mep, external, ane] = await Promise.all([
    fetchRepoJson("config.json"),
    fetchRepoJson("data/mep.json"),
    fetchRepoJson("data/externos.json"),
    fetchRepoJson("data/ane.json").catch(() => ({ jobs: [] })),
  ]);
  return { config, mep, external, ane };
}

/** Checks the MEP portal right now (takes about 20-40 seconds). */
export async function checkMepNow(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Error ${res.status}`);
  return res.json(); // { checkedAt, jobs }
}
