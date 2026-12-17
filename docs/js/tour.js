// Guided tour: highlights one part of the page at a time with a short explanation.
// Starts by itself the first time the page is opened; "Ver el tour otra vez" restarts it.

import { load, save } from "./storage.js";

const SEEN_KEY = "tour-visto";

const STEPS = [
  {
    target: null,
    title: "¡Hola, Mariana!",
    text: "Esta página junta en un solo lugar las vacantes del MEP y otras ofertas que encajan con tu perfil. Te muestro cómo se usa en un minuto.",
  },
  {
    target: ".tabs",
    title: "Tres pestañas",
    text: "MEP son las vacantes del portal del MEP. Otras ofertas son trabajos fuera del MEP que se buscan cada mañana. Ya apliqué guarda las que marcaste.",
  },
  {
    target: "#status",
    title: "Se actualiza sola",
    text: "El portal del MEP se revisa cada pocos minutos, y mientras tengas esta página abierta se refresca sola cada minuto. Aquí ves cuándo cambió por última vez.",
  },
  {
    target: "#refresh",
    title: "Revisar ahora",
    text: "Si no querés esperar, tocá este botón y la lista se actualiza en este momento.",
  },
  {
    target: ".filters",
    title: "Buscar y filtrar",
    text: "Buscá por puesto, institución o lugar, y filtrá por región. Con la casilla marcada solo ves las vacantes que encajan con tu perfil; desmarcala para ver todas.",
  },
  {
    target: ".card",
    title: "Cada vacante",
    text: "“Nueva” significa que apareció en las últimas 24 horas. “Lo que buscás” es una especialidad que pediste y “Relacionada con tu perfil” viene de tu CV. “Ver y aplicar” abre la oferta y “Ya apliqué” la guarda en tu lista.",
  },
  {
    target: "#profile",
    title: "Tu CV",
    text: "Si actualizás tu CV, subilo aquí en PDF. Se lee en tu compu y no se sube a ningún lado; solo se usa para saber qué vacantes encajan con vos.",
  },
  {
    target: "#notify",
    title: "Avisos",
    text: "Activá los avisos y la compu te notifica cuando aparece una vacante nueva mientras tenés la página abierta.",
  },
  {
    target: "#help",
    title: "¡Listo!",
    text: "Cuando quieras volver a ver esta guía, tocá “Ver el tour otra vez”, arriba. ¡Mucha suerte!",
  },
];

let index = 0;
let layer;

export function startTourIfFirstVisit() {
  if (!load(SEEN_KEY, false)) startTour();
}

export function startTour() {
  index = 0;
  layer ??= buildLayer();
  document.body.append(layer);
  show();
}

function buildLayer() {
  const el = document.createElement("div");
  el.className = "tour";
  el.innerHTML = `
    <div class="tour-spot"></div>
    <div class="tour-box" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      <p class="tour-step"></p>
      <h2 id="tour-title"></h2>
      <p class="tour-text"></p>
      <div class="tour-actions">
        <button class="secondary" data-action="close">Salir</button>
        <span class="spacer"></span>
        <button class="secondary" data-action="back">Anterior</button>
        <button data-action="next" class="button">Siguiente</button>
      </div>
    </div>`;
  el.addEventListener("click", (e) => {
    const action = e.target.dataset.action;
    if (action === "close") close();
    if (action === "back") (index--, show());
    if (action === "next") index === visibleSteps().length - 1 ? close() : (index++, show());
  });
  window.addEventListener("resize", () => layer?.isConnected && show());
  return el;
}

/** Skips steps whose element isn't on the page (e.g. no cards yet, notifications already on). */
function visibleSteps() {
  return STEPS.filter((s) => !s.target || isVisible(document.querySelector(s.target)));
}

function show() {
  const steps = visibleSteps();
  const step = steps[index];
  const target = step.target && document.querySelector(step.target);

  layer.querySelector(".tour-step").textContent = `${index + 1} de ${steps.length}`;
  layer.querySelector("#tour-title").textContent = step.title;
  layer.querySelector(".tour-text").textContent = step.text;
  layer.querySelector('[data-action="back"]').hidden = index === 0;
  layer.querySelector('[data-action="next"]').textContent = index === steps.length - 1 ? "Terminar" : "Siguiente";

  const spot = layer.querySelector(".tour-spot");
  const box = layer.querySelector(".tour-box");
  if (!target) {
    spot.style.cssText = "top:50%;left:50%;width:0;height:0";
    box.style.cssText = "top:50%;left:50%;transform:translate(-50%,-50%)";
    return;
  }
  target.scrollIntoView({ block: "center" });
  const r = target.getBoundingClientRect();
  const pad = 6;
  spot.style.cssText = `top:${r.top - pad}px;left:${r.left - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px`;
  const below = r.bottom + 12 + 200 < window.innerHeight;
  const left = Math.max(12, Math.min(r.left, window.innerWidth - 352));
  box.style.cssText = below ? `top:${r.bottom + 12}px;left:${left}px` : `bottom:${window.innerHeight - r.top + 12}px;left:${left}px`;
}

function close() {
  layer.remove();
  save(SEEN_KEY, true);
}

function isVisible(el) {
  return el && !el.hidden && el.offsetParent !== null;
}
