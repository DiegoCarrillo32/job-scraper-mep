// "Lo que busco en el MEP": the jobs Mariana wants found.
// The starting list is config.json "requested" (what she asked for at the beginning).
// She can add her own; they are saved in her browser (localStorage), not in the repo,
// in lowercase (matching ignores case and accents anyway, see matching.js).

import { load, save } from "./storage.js";
import { normalize } from "./text.js";

const KEY = "busquedas-propias";

/** Her own searches, newest first, in lowercase (older ones may have been saved with capitals). */
export function ownSearches() {
  return [...new Set(load(KEY, []).map(lower))];
}

const lower = (text) => text.toLocaleLowerCase("es-CR");

/** The starting list from config.json (fixed). */
export function startingSearches(config) {
  return [...config.requested.especialidades, ...config.requested.clasesPuesto];
}

/** Adds a search. Returns an error message for her, or "" if it was added. */
export function addSearch(text, config) {
  const clean = lower(text.replace(/\s+/g, " ").trim().slice(0, 80));
  if (normalize(clean).length < 3) return "Escribí al menos 3 letras.";
  const all = [...startingSearches(config), ...ownSearches()].map(normalize);
  if (all.includes(normalize(clean))) return "Eso ya está en tu lista.";
  save(KEY, [clean, ...ownSearches()]);
  return "";
}

export function removeSearch(text) {
  save(KEY, ownSearches().filter((s) => s !== lower(text)));
}
