// Decides how relevant a vacancy is for Mariana.
//   "requested": its specialty/position is one she asked for (config.requested)
//   "related":   it mentions a keyword from her CV (config.relatedKeywords)
//   "other":     everything else

const { normalize } = require("./text");

function classify(job, config) {
  const specialty = normalize(job.specialty);
  const position = normalize(job.position);

  const isRequested =
    config.requested.especialidades.some((s) => normalize(s) === specialty) ||
    config.requested.clasesPuesto.some((c) => normalize(c) === position);
  if (isRequested) return "requested";

  const text = `${specialty} ${position}`;
  if (config.relatedKeywords.some((k) => text.includes(normalize(k)))) return "related";

  return "other";
}

module.exports = { classify };
