// How well a MEP vacancy fits Mariana:
//   "requested": it is one of the jobs she wants (searches.js): the specialty or
//                position equals one from the starting list, or contains one she added
//   "related":   it mentions one of her profile areas (from her CV, see cv.js)
//   "other":     everything else

import { normalize } from "./text.js";

export function classify(job, config, activeAreas, ownSearches) {
  const specialty = normalize(job.specialty);
  const position = normalize(job.position);
  const text = `${specialty} ${position}`;

  const isRequested =
    config.requested.especialidades.some((s) => normalize(s) === specialty) ||
    config.requested.clasesPuesto.some((c) => normalize(c) === position) ||
    ownSearches.some((s) => text.includes(normalize(s)));
  if (isRequested) return "requested";

  const words = config.profileAreas
    .filter((area) => activeAreas.includes(area.label))
    .flatMap((area) => area.jobWords);
  if (words.some((w) => text.includes(normalize(w)))) return "related";

  return "other";
}
