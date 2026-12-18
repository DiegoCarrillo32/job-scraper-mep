// Page for Mariana. Wires the data, the views, and the buttons together.
//
//   login.js     the login: nothing shows or loads without the user name and password
//   data.js      loads and opens config.enc.json and data/*.enc.json (vault.js); live MEP check
//   matching.js  decides which MEP vacancies and ane.cr offers fit her
//   cv.js        reads her CV (in the browser) to know her profile areas
//   searches.js  the jobs she wants found (starting list + the ones she adds)
//   jobs.js      MEP + external + ane.cr jobs -> one card shape
//   applied.js   "Ya apliqué" list (localStorage)
//   render.js    draws everything
//   tour.js      guided tour

import { POLL_MS, LIVE_RESULT_MS } from "./settings.js";
import { loadAll, checkMepNow } from "./data.js";
import { activeAreas, savedProfile, readCv, forgetCv } from "./cv.js";
import { mepToCards, externalToCards, aneToCards } from "./jobs.js";
import { appliedJobs, appliedCount } from "./applied.js";
import { filterJobs, renderList, fillRegions, renderProfile, renderSearches, formatAgo, byId, icon } from "./render.js";
import { ownSearches, startingSearches, addSearch, removeSearch } from "./searches.js";
import { startTour, startTourIfFirstVisit } from "./tour.js";
import { rememberedKey, askLogin, touch, forget } from "./login.js";

const state = {
  view: "mep", // mep | externo | aplicadas | perfil
  data: null, // { config, mep, external, ane } from the repo
  live: null, // { checkedAt, jobs } from "Revisar ahora"
  key: null, // opens the encrypted data (login.js)
};

// ---------- data ----------

async function refreshFromRepo() {
  try {
    const before = state.data ? new Set(allJobs().map((j) => j.key)) : null;
    state.data = await loadAll(state.key);
    touch();
    if (before) announceNewJobs(allJobs().filter((j) => !before.has(j.key) && j.relevant));
    render();
  } catch (err) {
    if (err.name === "OperationError") return logout(); // the password changed: log in again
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
  const { config, mep, external, ane } = state.data;
  const areas = activeAreas(config);
  return [
    ...mepToCards(currentMep().jobs, mep.portalUrl || config.portalUrl, config, areas, ownSearches()),
    ...externalToCards(external.jobs),
    ...aneToCards(ane.jobs, config, areas, ownSearches()).filter((j) => j.relevant),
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
    ? `MEP revisado ${formatAgo(mep.checkedAt)}`
    : mep.changedAt
      ? `Último cambio en el MEP ${formatAgo(mep.changedAt)}`
      : "Todavía no hay datos del MEP";

  const isProfile = state.view === "perfil";
  byId("view-list").hidden = isProfile;
  byId("view-perfil").hidden = !isProfile;
  if (isProfile) return renderProfileView(jobs);

  const isMep = state.view === "mep";
  byId("only-relevant-label").hidden = !isMep;
  byId("region").hidden = !isMep;
  fillRegions(jobs.filter((j) => j.source === "mep").map((j) => j.place));

  const shown = state.view === "aplicadas" ? appliedJobs(jobs) : jobs.filter((j) => j.source === state.view);
  renderList(filterJobs(shown, state.view), state.view, render);
}

function renderProfileView(jobs) {
  const { config } = state.data;
  const mepTitles = jobs.filter((j) => j.source === "mep").flatMap((j) => [j.title, j.details[0][1]]);
  const suggestions = [...new Set(mepTitles.filter((t) => t && !t.startsWith("Sin Especialidad")))].sort();
  renderSearches(ownSearches(), startingSearches(config), suggestions, (text) => (removeSearch(text), render()));
  renderProfile(savedProfile(), activeAreas(config));
}

// ---------- buttons ----------

/**
 * "Revisar el MEP ahora": asks the Vercel function (config.json "refreshUrl") to check
 * the portal right now. Without that URL, or if it fails, it re-reads the saved data,
 * which the GitHub Action keeps up to date every few minutes.
 */
async function onRefreshClick() {
  const button = byId("refresh");
  const label = button.querySelector("span");
  const url = state.data?.config.refreshUrl;
  button.disabled = true;
  button.classList.add("spinning");
  label.textContent = url ? "Revisando…" : "Actualizando…";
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
  button.classList.remove("spinning");
  button.replaceChildren(icon("check"), label);
  label.textContent = "Listo";
  setTimeout(() => {
    button.replaceChildren(icon("refresh-cw"), label);
    label.textContent = "Revisar ahora";
    button.disabled = false;
  }, 3000);
}

function onSearchAdded(event) {
  event.preventDefault();
  const input = byId("new-search");
  const error = addSearch(input.value, state.data.config);
  byId("search-msg").textContent = error || `Listo, ahora también se busca “${input.value.trim()}”.`;
  if (!error) input.value = "";
  render();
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

function announceNewJobs(jobs) {
  if (jobs.length) document.title = `(${jobs.length}) Vacantes para Mariana`;
}

/** Fills the parts of the page that come from config.json. */
function fillFromConfig(config) {
  byId("how-mep-link").href = config.portalUrl;
  byId("ntfy-topic").textContent = config.ntfyTopic;
  byId("alerts").hidden = !config.ntfyTopic;
}

async function onCopyTopic() {
  const label = byId("copy-topic").querySelector("span");
  try {
    await navigator.clipboard.writeText(byId("ntfy-topic").textContent);
    label.textContent = "Copiado";
  } catch {
    label.textContent = "Copialo a mano";
  }
  setTimeout(() => (label.textContent = "Copiar"), 2500);
}

function logout() {
  forget();
  location.reload();
}

// ---------- start ----------

function showView(view) {
  state.view = view;
  document.querySelectorAll(".tabs button").forEach((t) => t.setAttribute("aria-selected", t.dataset.view === view));
  document.title = "Vacantes para Mariana";
  render();
  window.scrollTo(0, 0);
}

document.querySelectorAll(".tabs button").forEach((tab) => tab.addEventListener("click", () => showView(tab.dataset.view)));
["search", "region", "only-relevant"].forEach((id) => byId(id).addEventListener("input", render));
byId("refresh").addEventListener("click", onRefreshClick);
byId("cv-file").addEventListener("change", onCvChosen);
byId("search-form").addEventListener("submit", onSearchAdded);
byId("forget-cv").addEventListener("click", () => (forgetCv(), (byId("cv-status").textContent = ""), render()));
byId("help").addEventListener("click", () => (showView("mep"), startTour()));
byId("copy-topic").addEventListener("click", onCopyTopic);
byId("logout").addEventListener("click", logout);

state.key = (await rememberedKey()) ?? (await askLogin(byId("login"), byId("login-msg")));
byId("app").hidden = false;
await refreshFromRepo();
if (state.data) fillFromConfig(state.data.config);
startTourIfFirstVisit();
setInterval(refreshFromRepo, POLL_MS);
