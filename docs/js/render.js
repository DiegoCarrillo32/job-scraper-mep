// Draws the list of jobs and the small bits of UI around it.

import { NEW_FOR_MS } from "./settings.js";
import { isApplied, appliedAt, toggleApplied } from "./applied.js";
import { normalize } from "./text.js";

const MATCH_LABEL = { requested: "Lo que buscás", related: "Relacionada con tu perfil" };

/** Applies the search box, region and "solo las que encajan" filters. */
export function filterJobs(jobs, view) {
  const query = normalize(byId("search").value);
  const region = byId("region").value;
  const onlyRelevant = byId("only-relevant").checked;

  let result = jobs;
  if (view === "mep" && onlyRelevant) result = result.filter((j) => j.relevant);
  if (view === "mep" && region) result = result.filter((j) => j.place === region);
  if (query) result = result.filter((j) => normalize(`${j.title} ${j.subtitle} ${j.place}`).includes(query));
  return result;
}

export function renderList(jobs, view, onChange) {
  const list = byId("list");
  list.replaceChildren(...jobs.map((job) => renderCard(job, view, onChange)));
  if (!jobs.length) list.innerHTML = `<p class="empty">${emptyMessage(view)}</p>`;
}

function renderCard(job, view, onChange) {
  const card = byId("card").content.firstElementChild.cloneNode(true);
  const applied = isApplied(job.key);
  card.classList.toggle("applied", applied && view !== "aplicadas");

  const badges = card.querySelector(".badges");
  if (job.since && Date.now() - new Date(job.since) < NEW_FOR_MS) addBadge(badges, "Nueva", "new");
  if (MATCH_LABEL[job.match]) addBadge(badges, MATCH_LABEL[job.match]);
  if (view === "aplicadas") addBadge(badges, job.source === "mep" ? "MEP" : "Otra oferta", "plain");
  if (job.gone) addBadge(badges, "Ya no está publicada", "plain");
  if (applied) addBadge(badges, `Aplicaste el ${new Date(appliedAt(job.key)).toLocaleDateString("es-CR")}`, "plain");

  card.querySelector(".title").textContent = job.title || "Sin título";
  card.querySelector(".subtitle").textContent = job.subtitle || "";
  const dl = card.querySelector(".details");
  for (const [label, value] of job.details || []) {
    if (!value) continue;
    dl.append(Object.assign(document.createElement("dt"), { textContent: label }));
    dl.append(Object.assign(document.createElement("dd"), { textContent: value }));
  }

  const link = card.querySelector(".apply");
  if (typeof job.applyUrl === "string" && job.applyUrl.startsWith("https://")) link.href = job.applyUrl;
  else link.remove();

  const toggle = card.querySelector(".toggle-applied");
  toggle.textContent = applied ? "Quitar de aplicadas" : "Ya apliqué";
  toggle.addEventListener("click", () => (toggleApplied(job), onChange()));
  return card;
}

function emptyMessage(view) {
  if (view === "aplicadas") return "Todavía no marcaste ninguna vacante como aplicada.";
  if (view === "externo") return "No hay otras ofertas por ahora.";
  return "No hay vacantes que encajen en este momento. Desmarcá “Solo las que encajan conmigo” para ver todas, o agregá puestos en Mi búsqueda.";
}

export function fillRegions(regions) {
  const select = byId("region");
  const wanted = [...new Set(regions.filter(Boolean))].sort();
  const current = [...select.options].slice(1).map((o) => o.value);
  if (wanted.join("|") === current.join("|")) return;
  const selected = select.value;
  select.replaceChildren(select.options[0], ...wanted.map((r) => new Option(r, r)));
  select.value = wanted.includes(selected) ? selected : "";
}

export function renderProfile(profile, areas) {
  byId("profile-source").textContent = profile
    ? `Usando tu CV “${profile.fileName}”, leído el ${new Date(profile.readAt).toLocaleDateString("es-CR")}.`
    : "Usando el CV que Kosti cargó al inicio.";
  byId("profile-areas").replaceChildren(...areas.map((a) => Object.assign(document.createElement("li"), { textContent: a })));
  byId("forget-cv").hidden = !profile;
}

export function formatAgo(iso) {
  const minutes = Math.round((Date.now() - new Date(iso)) / 60000);
  if (minutes < 1) return "hace un momento";
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  return new Date(iso).toLocaleString("es-CR", { dateStyle: "medium", timeStyle: "short" });
}

export function byId(id) {
  return document.getElementById(id);
}

function addBadge(container, text, kind = "") {
  container.append(Object.assign(document.createElement("span"), { className: `badge ${kind}`, textContent: text }));
}

/** "Lo que busco en el MEP": her own searches (removable), the starting list, and suggestions. */
export function renderSearches(own, starting, suggestions, onRemove) {
  const chip = (text) => Object.assign(document.createElement("li"), { textContent: text });
  byId("own-searches").replaceChildren(
    ...own.map((text) => {
      const li = chip(text);
      const remove = Object.assign(document.createElement("button"), { className: "remove", type: "button" });
      remove.append(icon("x"));
      remove.setAttribute("aria-label", `Quitar ${text}`);
      remove.addEventListener("click", () => onRemove(text));
      li.append(remove);
      return li;
    }),
  );
  if (!own.length) byId("own-searches").append(Object.assign(chip("Todavía no agregaste ninguno."), { className: "empty-chip" }));
  byId("starting-searches").replaceChildren(...starting.map(chip));
  byId("job-suggestions").replaceChildren(...suggestions.map((s) => new Option(s)));
}

/** A Lucide icon from the sprite in index.html. */
export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "i");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `#i-${name}`);
  svg.append(use);
  return svg;
}
