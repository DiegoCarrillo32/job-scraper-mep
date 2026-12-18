// Turns MEP vacancies, external offers and ane.cr offers into one shape the page can show.

import { classify, classifyText } from "./matching.js";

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

/** Offers from ane.cr (scripts/ane.mjs). Shown with the other offers when they fit her. */
export function aneToCards(aneJobs, config, areas, ownSearches) {
  return aneJobs.map((j) => {
    const match = classifyText(`${j.title} ${j.occupation}`, config, areas, ownSearches);
    return {
      key: `ane-${j.id}`,
      source: "externo",
      title: j.title,
      subtitle: j.company,
      place: j.locations.join(" · "),
      details: [
        ["Ocupación", j.occupation],
        ["Lugar", j.locations.join(" · ")],
        ["Plazas", j.slots && String(j.slots)],
        ["Publicada", j.publishedOn && new Date(`${j.publishedOn}T12:00:00`).toLocaleDateString("es-CR")],
        ["Área", j.area],
        ["Fuente", "ane.cr (Brete)"],
        ["Para aplicar", "Buscala en la lista de ane.cr; el detalle pide una cuenta gratis ahí"],
      ],
      applyUrl: j.url,
      since: j.firstSeen,
      match,
      relevant: match !== "other",
    };
  });
}
