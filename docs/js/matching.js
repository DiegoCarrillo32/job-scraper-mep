// How well a MEP vacancy fits Mariana:
//   "requested": it is one of the jobs she wants (searches.js): the specialty or
//                position equals one from the starting list (signs like "/" or ","
//                don't count), or has every word of one she added, in any order
//   "related":   it mentions one of her profile areas (from her CV, see cv.js)
//   "other":     everything else
// classifyText does the same for a plain job title (offers from ane.cr).

import { normalize } from "./text.js";

// Small words that don't decide anything: "labores de oficina" = "labores oficina".
const FILLER = new Set(["de", "del", "la", "las", "el", "los", "y", "e", "en", "para", "a"]);

/** Words without signs: "Administración / Generalista" -> ["administracion", "generalista"] */
export function words(text) {
  return normalize(text).replace(/[^a-z0-9ñ]+/g, " ").trim().split(" ").filter(Boolean);
}

/** Same name ignoring signs, case and accents. */
function sameName(a, b) {
  return words(a).join(" ") === words(b).join(" ");
}

/** The name appears as whole words inside the text, ignoring signs. */
function containsName(text, name) {
  const key = words(name).join(" ");
  return key !== "" && ` ${words(text).join(" ")} `.includes(` ${key} `);
}

/** "recursos" also finds "recurso"; "oficinas" also "oficina". */
function stem(word) {
  if (word.length > 4 && word.endsWith("es")) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s")) return word.slice(0, -1);
  return word;
}

/**
 * Every word she wrote (except "de", "del"...) is in the text, in any order.
 * A word counts when a word of the text starts with it, so "oficin" still finds "oficinista".
 */
export function hasAllWords(text, search) {
  const wanted = words(search).filter((w) => !FILLER.has(w));
  if (wanted.length === 0) return false;
  const have = words(text);
  return wanted.every((w) => have.some((h) => h.startsWith(stem(w))));
}

export function classify(job, config, activeAreas, ownSearches) {
  const isRequested =
    config.requested.especialidades.some((s) => sameName(s, job.specialty)) ||
    config.requested.clasesPuesto.some((c) => sameName(c, job.position)) ||
    ownSearches.some((s) => hasAllWords(`${job.specialty} ${job.position}`, s));
  if (isRequested) return "requested";
  return related(normalize(`${job.specialty} ${job.position}`), config, activeAreas);
}

/**
 * Same idea for any job title (offers outside the MEP, like ane.cr): "requested" when
 * it contains a job from the starting list or has every word of one she added,
 * "related" when it mentions one of her active CV areas, otherwise "other".
 */
export function classifyText(title, config, activeAreas, ownSearches) {
  const starting = [...config.requested.especialidades, ...config.requested.clasesPuesto];
  if (starting.some((s) => containsName(title, s)) || ownSearches.some((s) => hasAllWords(title, s))) {
    return "requested";
  }
  return related(normalize(title), config, activeAreas);
}

function related(text, config, activeAreas) {
  const jobWords = config.profileAreas
    .filter((area) => activeAreas.includes(area.label))
    .flatMap((area) => area.jobWords);
  return jobWords.some((w) => text.includes(normalize(w))) ? "related" : "other";
}
