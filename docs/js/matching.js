// How well a MEP vacancy fits Mariana:
//   "requested": its specialty or position is one she asked for (config.requested)
//   "related":   it mentions one of her profile areas (from her CV, see cv.js)
//   "other":     everything else

import { normalize } from "./text.js";

export function classify(job, config, activeAreas) {
  const specialty = normalize(job.specialty);
  const position = normalize(job.position);

  const isRequested =
    config.requested.especialidades.some((s) => normalize(s) === specialty) ||
    config.requested.clasesPuesto.some((c) => normalize(c) === position);
  if (isRequested) return "requested";

  const text = `${specialty} ${position}`;
  const words = config.profileAreas
    .filter((area) => activeAreas.includes(area.label))
    .flatMap((area) => area.jobWords);
  if (words.some((w) => text.includes(normalize(w)))) return "related";

  return "other";
}
