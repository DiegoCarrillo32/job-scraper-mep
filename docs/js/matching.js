// How well a MEP vacancy fits Mariana:
//   "requested": it is one of the jobs she wants (searches.js): the specialty or
//                position equals one from the starting list, or contains one she added
//   "related":   it mentions one of her profile areas (from her CV, see cv.js)
//   "other":     everything else
// classifyText does the same for a plain job title (offers from ane.cr).

import { normalize } from "./text.js";

export function classify(job, config, activeAreas, ownSearches) {
  const specialty = normalize(job.specialty);
  const position = normalize(job.position);

  const isRequested =
    config.requested.especialidades.some((s) => normalize(s) === specialty) ||
    config.requested.clasesPuesto.some((c) => normalize(c) === position);
  if (isRequested) return "requested";
  return fits(`${specialty} ${position}`, ownSearches, config, activeAreas);
}

/**
 * Same idea for any job title (offers outside the MEP, like ane.cr): "requested" when
 * it contains a job from the starting list or one she added, "related" when it
 * mentions one of her active CV areas, otherwise "other".
 */
export function classifyText(title, config, activeAreas, ownSearches) {
  const wanted = [...config.requested.especialidades, ...config.requested.clasesPuesto, ...ownSearches];
  return fits(normalize(title), wanted, config, activeAreas);
}

function fits(text, wanted, config, activeAreas) {
  if (wanted.some((s) => text.includes(normalize(s)))) return "requested";

  const words = config.profileAreas
    .filter((area) => activeAreas.includes(area.label))
    .flatMap((area) => area.jobWords);
  if (words.some((w) => text.includes(normalize(w)))) return "related";

  return "other";
}
