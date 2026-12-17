// Page for Mariana: shows MEP vacancies (data/mep.json, updated by the
// GitHub Actions scraper) and other job offers (data/externos.json).
// "Ya apliqué" is saved only in this browser (localStorage).

const REPO = "DiegoCarrillo32/job-scraper-mep";
const BRANCH = "main";
const POLL_MS = 60_000; // re-check the data every minute while the page is open
const NEW_FOR_MS = 24 * 60 * 60 * 1000; // "Nueva" badge for 24 hours
const APPLIED_KEY = "vacantes-aplicadas";

const MATCH_LABEL = { requested: "Lo que busca", related: "Relacionada con su perfil" };

const state = {
  view: "mep",
  mep: { updatedAt: null, jobs: [] },
  external: { jobs: [] },
  applied: JSON.parse(localStorage.getItem(APPLIED_KEY) || "{}"),
  loaded: false,
};

// ---------- data loading ----------

const etags = {};
const cache = {};

/** Reads a file from the repo. Uses the GitHub API (fresh) and falls back to raw.githubusercontent.com. */
async function fetchRepoJson(path) {
  try {
    const headers = { Accept: "application/vnd.github.raw+json" };
    if (etags[path]) headers["If-None-Match"] = etags[path]; // a 304 doesn't count against GitHub's rate limit
    const res = await fetch(`https://api.github.com/repos/${REPO}/contents/${path}?ref=${BRANCH}`, { headers });
    if (res.status === 304) return cache[path];
    if (!res.ok) throw new Error(res.status);
    etags[path] = res.headers.get("ETag");
    return (cache[path] = await res.json());
  } catch {
    const res = await fetch(`https://raw.githubusercontent.com/${REPO}/${BRANCH}/${path}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`No se pudo cargar ${path}`);
    return (cache[path] = await res.json());
  }
}

async function refresh() {
  try {
    const [mep, external] = await Promise.all([fetchRepoJson("data/mep.json"), fetchRepoJson("data/externos.json")]);
    const before = new Set(allJobs().map((j) => j.key));
    state.mep = mep;
    state.external = external;
    if (state.loaded) announceNewJobs(allJobs().filter((j) => !before.has(j.key) && j.relevant));
    state.loaded = true;
    render();
  } catch (err) {
    document.getElementById("status").textContent = `No se pudieron cargar las vacantes (${err.message}). Se reintenta en un minuto.`;
  }
}

// ---------- one shape for MEP and external jobs ----------

function allJobs() {
  const mep = state.mep.jobs.map((j) => ({
    key: `mep-${j.id}`,
    source: "mep",
    title: j.specialty && j.specialty !== "Sin Especialidad" ? j.specialty : j.position,
    subtitle: j.school,
    place: j.region,
    details: [
      ["Puesto", j.position],
      ["Región", j.region],
      ["Lecciones", j.lessons],
      ["Rige", j.startsOn],
      ["Vence", j.endsOn],
      ["Vacante", j.id],
    ],
    applyUrl: state.mep.portalUrl || "https://apps.mep.go.cr/formulario?shem=rimspwouoe",
    since: j.firstSeen,
    match: j.match,
    relevant: j.match !== "other",
  }));
  const external = state.external.jobs.map((j) => ({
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
  return [...mep, ...external];
}

// ---------- "ya apliqué" ----------

function toggleApplied(job) {
  if (state.applied[job.key]) delete state.applied[job.key];
  else
    state.applied[job.key] = {
      at: new Date().toISOString(),
      // keep a copy so it still shows after the offer disappears
      job: { key: job.key, source: job.source, title: job.title, subtitle: job.subtitle, place: job.place, details: job.details, applyUrl: job.applyUrl, since: job.since },
    };
  localStorage.setItem(APPLIED_KEY, JSON.stringify(state.applied));
  render();
}

// ---------- rendering ----------

function visibleJobs() {
  const query = normalize(document.getElementById("search").value);
  const region = document.getElementById("region").value;
  const onlyRelevant = document.getElementById("only-relevant").checked;

  let jobs;
  if (state.view === "aplicadas") {
    const current = new Map(allJobs().map((j) => [j.key, j]));
    jobs = Object.entries(state.applied)
      .sort((a, b) => b[1].at.localeCompare(a[1].at))
      .map(([key, saved]) => current.get(key) || { ...saved.job, gone: true });
  } else {
    jobs = allJobs().filter((j) => j.source === state.view);
    if (state.view === "mep" && onlyRelevant) jobs = jobs.filter((j) => j.relevant);
    if (state.view === "mep" && region) jobs = jobs.filter((j) => j.place === region);
  }
  if (query) jobs = jobs.filter((j) => normalize(`${j.title} ${j.subtitle} ${j.place}`).includes(query));
  return jobs;
}

function render() {
  const jobs = allJobs();
  setText("count-mep", jobs.filter((j) => j.source === "mep" && j.relevant).length);
  setText("count-externos", jobs.filter((j) => j.source === "externo").length);
  setText("count-aplicadas", Object.keys(state.applied).length);
  setText(
    "status",
    state.mep.updatedAt
      ? `Último cambio en el MEP: ${formatAgo(state.mep.updatedAt)}. Se revisa solo cada minuto.`
      : "Todavía no hay datos del MEP.",
  );

  document.getElementById("only-relevant-label").hidden = state.view !== "mep";
  document.getElementById("region").hidden = state.view !== "mep";
  fillRegions(jobs.filter((j) => j.source === "mep").map((j) => j.place));

  const list = document.getElementById("list");
  list.replaceChildren(...visibleJobs().map(renderCard));
  if (!list.children.length) list.innerHTML = `<p class="empty">${emptyMessage()}</p>`;
}

function renderCard(job) {
  const card = document.getElementById("card").content.firstElementChild.cloneNode(true);
  const applied = Boolean(state.applied[job.key]);
  card.classList.toggle("applied", applied && state.view !== "aplicadas");

  const badges = card.querySelector(".badges");
  if (job.since && Date.now() - new Date(job.since) < NEW_FOR_MS) addBadge(badges, "Nueva", "new");
  if (MATCH_LABEL[job.match]) addBadge(badges, MATCH_LABEL[job.match]);
  if (state.view === "aplicadas") addBadge(badges, job.source === "mep" ? "MEP" : "Otra oferta", "plain");
  if (job.gone) addBadge(badges, "Ya no está publicada", "plain");
  if (applied) addBadge(badges, `Aplicó el ${new Date(state.applied[job.key].at).toLocaleDateString("es-CR")}`, "plain");

  card.querySelector(".title").textContent = job.title || "Sin título";
  card.querySelector(".subtitle").textContent = job.subtitle || "";
  const dl = card.querySelector(".details");
  for (const [label, value] of job.details || []) {
    if (!value) continue;
    dl.append(Object.assign(document.createElement("dt"), { textContent: label }));
    dl.append(Object.assign(document.createElement("dd"), { textContent: value }));
  }

  const link = card.querySelector(".apply");
  if (isSafeUrl(job.applyUrl)) link.href = job.applyUrl;
  else link.remove();

  const toggle = card.querySelector(".toggle-applied");
  toggle.textContent = applied ? "Quitar de aplicadas" : "Ya apliqué";
  toggle.addEventListener("click", () => toggleApplied(job));
  return card;
}

function emptyMessage() {
  if (!state.loaded) return "Cargando…";
  if (state.view === "aplicadas") return "Todavía no marcó ninguna vacante como aplicada.";
  if (state.view === "externos") return "No hay otras ofertas por ahora.";
  return "No hay vacantes que coincidan en este momento.";
}

// ---------- notifications for new jobs while the page is open ----------

function announceNewJobs(jobs) {
  if (!jobs.length) return;
  document.title = `(${jobs.length}) Vacantes para Mariana`;
  if ("Notification" in window && Notification.permission === "granted") {
    for (const j of jobs) new Notification("Nueva vacante", { body: `${j.title} – ${j.subtitle || j.place || ""}` });
  }
}

function setupNotifyButton() {
  const button = document.getElementById("notify");
  if (!("Notification" in window) || Notification.permission !== "default") return;
  button.hidden = false;
  button.addEventListener("click", async () => {
    await Notification.requestPermission();
    button.hidden = true;
  });
}

// ---------- helpers ----------

function normalize(text) {
  return (text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}
function setText(id, value) {
  document.getElementById(id).textContent = value;
}
function addBadge(container, text, kind = "") {
  container.append(Object.assign(document.createElement("span"), { className: `badge ${kind}`, textContent: text }));
}
function isSafeUrl(url) {
  return typeof url === "string" && /^https:\/\//.test(url);
}
function fillRegions(regions) {
  const select = document.getElementById("region");
  const wanted = [...new Set(regions.filter(Boolean))].sort();
  const current = [...select.options].slice(1).map((o) => o.value);
  if (wanted.join("|") === current.join("|")) return;
  const selected = select.value;
  select.replaceChildren(select.options[0], ...wanted.map((r) => new Option(r, r)));
  select.value = wanted.includes(selected) ? selected : "";
}
function formatAgo(iso) {
  const minutes = Math.round((Date.now() - new Date(iso)) / 60000);
  if (minutes < 1) return "hace un momento";
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  return new Date(iso).toLocaleString("es-CR", { dateStyle: "medium", timeStyle: "short" });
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
["search", "region", "only-relevant"].forEach((id) => document.getElementById(id).addEventListener("input", render));
setupNotifyButton();
refresh();
setInterval(refresh, POLL_MS);
