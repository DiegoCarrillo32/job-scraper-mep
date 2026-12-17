// Turns MEP vacancies and external offers into one shape the page can show.

import { classify } from "./matching.js";

export function mepToCards(mepJobs, portalUrl, config, areas, ownSearches) {
  return mepJobs.map((j) => {
    const match = classify(j, config, areas, ownSearches);
    return {
      key: `mep-${j.id ?? j.vacancy}`,
      source: "mep",
      title: j.specialty && !j.specialty.startsWith("Sin Especialidad") ? j.specialty : j.position,
      subtitle: j.school,
      place: j.region,
      details: [
        ["Puesto", j.position],
        ["Región", j.region],
        ["Lecciones", j.lessons],
        ["Rige", j.startsOn],
        ["Vence", j.endsOn],
        ["Vacante", j.id ?? j.vacancy],
      ],
      applyUrl: portalUrl,
      since: j.firstSeen,
      match,
      relevant: match !== "other",
    };
  });
}

export function externalToCards(externalJobs) {
  return externalJobs.map((j) => ({
    key: `ext-${j.id}`,
    source: "externo",
    title: j.title,
    subtitle: j.company,
    place: j.location,
    details: [
      ["Lugar", j.location],
      ["Fuente", j.source],
      ["Agregada", j.addedAt && new Date(j.addedAt).toLocaleDateString("es-CR")],
    ],
    applyUrl: j.applyUrl || j.url,
    since: j.addedAt,
    relevant: true,
  }));
}
