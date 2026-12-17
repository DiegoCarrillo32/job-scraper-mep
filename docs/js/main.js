// Page for Mariana. Wires the data, the views, and the buttons together.
//
//   data.js      loads config.json, data/mep.json, data/externos.json; live MEP check
//   matching.js  decides which MEP vacancies fit her
//   cv.js        reads her CV (in the browser) to know her profile areas
//   jobs.js      MEP + external jobs -> one card shape
//   applied.js   "Ya apliqué" list (localStorage)
//   render.js    draws everything
//   tour.js      guided tour

import { POLL_MS, LIVE_RESULT_MS } from "./settings.js";
import { loadAll, checkMepNow } from "./data.js";
import { activeAreas, savedProfile, readCv, forgetCv } from "./cv.js";
import { mepToCards, externalToCards } from "./jobs.js";
import { appliedJobs, appliedCount } from "./applied.js";
import { filterJobs, renderList, fillRegions, renderProfile, formatAgo, byId } from "./render.js";
import { startTour, startTourIfFirstVisit } from "./tour.js";

const state = {
  view: "mep",
  data: null, // { config, mep, external } from the repo
  live: null, // { checkedAt, jobs } from "Revisar ahora"
};

// ---------- data ----------

async function refreshFromRepo() {
  try {
    const before = state.data ? new Set(allJobs().map((j) => j.key)) : null;
    state.data = await loadAll();
    if (before) announceNewJobs(allJobs().filter((j) => !before.has(j.key) && j.relevant));
    render();
  } catch (err) {
    byId("status").textContent = `No se pudieron cargar las vacantes (${err.message}). Se reintenta en un minuto.`;
  }
}

/** The MEP list to show: a recent live check wins over the saved file. */
function currentMep() {
  const saved = state.data.mep;
  const live = state.live;
  if (!live || Date.now() - new Date(live.checkedAt) > LIVE_RESULT_MS || live.checkedAt < (saved.updatedAt || "")) {
    return { jobs: saved.jobs, changedAt: saved.updatedAt };
  }
  const firstSeen = new Map(saved.jobs.map((j) => [j.id, j.firstSeen]));
  const jobs = live.jobs.map((j) => ({ id: j.vacancy, ...j, firstSeen: firstSeen.get(j.vacancy) || live.checkedAt }));
  return { jobs, changedAt: saved.updatedAt, checkedAt: live.checkedAt };
}

function allJobs() {
  const { config, mep, external } = state.data;
  return [
    ...mepToCards(currentMep().jobs, mep.portalUrl || config.portalUrl, config, activeAreas(config)),
    ...externalToCards(external.jobs),
  ];
}

// ---------- drawing ----------

function render() {
  if (!state.data) return;
  const jobs = allJobs();
  const mep = currentMep();

  byId("count-mep").textContent = jobs.filter((j) => j.source === "mep" && j.relevant).length;
  byId("count-externo").textContent = jobs.filter((j) => j.source === "externo").length;
  byId("count-aplicadas").textContent = appliedCount();
  byId("status").textContent = mep.checkedAt
    ? `Revisado en el MEP ${formatAgo(mep.checkedAt)}.`
    : mep.changedAt
      ? `Último cambio en el MEP: ${formatAgo(mep.changedAt)}. Se revisa solo cada pocos minutos.`
      : "Todavía no hay datos del MEP.";

  const isMep = state.view === "mep";
  byId("only-relevant-label").hidden = !isMep;
  byId("region").hidden = !isMep;
  fillRegions(jobs.filter((j) => j.source === "mep").map((j) => j.place));

  const shown = state.view === "aplicadas" ? appliedJobs(jobs) : jobs.filter((j) => j.source === state.view);
  renderList(filterJobs(shown, state.view), state.view, render);
  renderProfile(savedProfile(), activeAreas(state.data.config));
}

// ---------- buttons ----------

/**
 * "Revisar el MEP ahora": asks the Vercel function (config.json "refreshUrl") to check
 * the portal right now. Without that URL, or if it fails, it re-reads the saved data,
 * which the GitHub Action keeps up to date every few minutes.
 */
async function onRefreshClick() {
  const button = byId("refresh");
  const url = state.data?.config.refreshUrl;
  button.disabled = true;
  button.textContent = url ? "Revisando el MEP…" : "Actualizando…";
  let checkedLive = false;
  if (url) {
    try {
      state.live = await checkMepNow(url);
      checkedLive = true;
    } catch {
      // fall back to the saved data below
    }
  }
  if (!checkedLive) await refreshFromRepo();
  render();
  button.textContent = "Listo ✓";
  setTimeout(() => ((button.disabled = false), (button.textContent = "Revisar el MEP ahora")), 3000);
}

async function onCvChosen(event) {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  const status = byId("cv-status");
  status.textContent = "Leyendo tu CV…";
  try {
    const profile = await readCv(file, state.data.config);
    status.textContent = profile.areas.length
      ? "¡Listo! Ya se usa tu CV nuevo para marcar las vacantes."
      : "Se leyó el CV pero no se encontraron áreas conocidas. Se siguen usando las de antes.";
    if (!profile.areas.length) forgetCv();
    render();
  } catch (err) {
    status.textContent = err.message;
  }
}

function setupNotifications() {
  const button = byId("notify");
  if (!("Notification" in window) || Notification.permission !== "default") return;
  button.hidden = false;
  button.addEventListener("click", async () => {
    await Notification.requestPermission();
    button.hidden = true;
  });
}

function announceNewJobs(jobs) {
  if (!jobs.length) return;
  document.title = `(${jobs.length}) Vacantes para Mariana`;
  if ("Notification" in window && Notification.permission === "granted") {
    for (const j of jobs) new Notification("Nueva vacante", { body: `${j.title} – ${j.subtitle || j.place || ""}` });
  }
}

// ---------- start ----------

document.querySelectorAll(".tabs button").forEach((tab) =>
  tab.addEventListener("click", () => {
    state.view = tab.dataset.view;
    document.querySelectorAll(".tabs button").forEach((t) => t.setAttribute("aria-selected", t === tab));
    document.title = "Vacantes para Mariana";
    render();
  }),
);
["search", "region", "only-relevant"].forEach((id) => byId(id).addEventListener("input", render));
byId("refresh").addEventListener("click", onRefreshClick);
byId("cv-file").addEventListener("change", onCvChosen);
byId("forget-cv").addEventListener("click", () => (forgetCv(), (byId("cv-status").textContent = ""), render()));
byId("help").addEventListener("click", startTour);
setupNotifications();

await refreshFromRepo();
startTourIfFirstVisit();
setInterval(refreshFromRepo, POLL_MS);
