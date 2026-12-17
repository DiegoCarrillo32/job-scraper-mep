// Mariana's CV. The PDF is read inside her browser and never uploaded anywhere.
// Only the profile areas found in it (e.g. "Recursos humanos") are kept, in localStorage.

import { PDFJS_URL, PDFJS_WORKER_URL } from "./settings.js";
import { load, save } from "./storage.js";
import { normalize } from "./text.js";

const KEY = "perfil-cv";

/** { fileName, readAt, areas: [labels] } or null if she hasn't uploaded one. */
export function savedProfile() {
  return load(KEY, null);
}

/** Areas used for matching: from her uploaded CV, or the defaults in config.json. */
export function activeAreas(config) {
  return savedProfile()?.areas ?? config.defaultAreas;
}

export async function readCv(file, config) {
  const text = normalize(await pdfToText(file));
  if (text.length < 50) throw new Error("No se pudo leer texto en ese PDF. ¿Es un PDF escaneado como imagen?");

  const areas = config.profileAreas
    .filter((area) => area.cvWords.some((w) => text.includes(normalize(w))))
    .map((area) => area.label);

  const profile = { fileName: file.name, readAt: new Date().toISOString(), areas };
  save(KEY, profile);
  return profile;
}

export function forgetCv() {
  localStorage.removeItem(KEY);
}

async function pdfToText(file) {
  const pdfjs = await import(PDFJS_URL);
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  let text = "";
  for (let i = 1; i <= pdf.numPages; i++) {
    const content = await (await pdf.getPage(i)).getTextContent();
    text += content.items.map((item) => item.str).join(" ") + "\n";
  }
  return text;
}
