// Guided tour: highlights one part of the page at a time with a short explanation.
// Starts by itself the first time the page is opened; "Ver el tour" restarts it.

import { load, save } from "./storage.js";

const SEEN_KEY = "tour-visto";

const STEPS = [
  {
    target: null,
    title: "¡Hola, Mariana!",
    text: "Esta página junta en un solo lugar las vacantes del MEP y otras ofertas que encajan con vos. Te muestro cómo se usa en un minuto.",
  },
  {
    target: ".tabs",
    title: "Las secciones, abajo",
    text: "MEP son las vacantes del portal del MEP. Otras son trabajos fuera del MEP: los que se buscan cada mañana y los de ane.cr. Apliqué guarda las que marcaste. Mi búsqueda es lo que buscás y tu CV.",
  },
  {
    target: "#how",
    title: "Cómo funciona",
    text: "Aquí está explicado de dónde salen los trabajos, cada cuánto se revisan y qué pasa con tus datos. Tocalo para abrirlo.",
  },
  {
    target: "#status",
    title: "Se actualiza sola",
    text: "El portal del MEP se revisa cada pocos minutos, y mientras tengas la página abierta se refresca sola cada minuto. Aquí ves cuándo cambió por última vez.",
  },
  {
    target: "#refresh",
    title: "Revisar ahora",
    text: "Si no querés esperar, tocá este botón y la lista se actualiza en este momento.",
  },
  {
    target: ".filters",
    title: "Buscar y filtrar",
    text: "Buscá por puesto, institución o lugar, y filtrá por región. Con la casilla marcada solo ves las vacantes que encajan con vos; desmarcala para ver todas.",
  },
  {
    target: ".card",
    title: "Cada vacante",
    text: "“Nueva” significa que apareció en las últimas 24 horas. “Lo que buscás” es un puesto de tu lista y “Relacionada con tu perfil” viene de tu CV. “Ver y aplicar” abre la oferta y “Ya apliqué” la guarda.",
  },
  {
    target: '.tabs [data-view="perfil"]',
    title: "Mi búsqueda",
    text: "Aquí ves los puestos que se buscan en el MEP y podés agregar otros o quitar los que agregaste. También podés subir tu CV actualizado y activar los avisos en el teléfono.",
  },
  {
    target: "#help",
    title: "¡Listo!",
    text: "Cuando quieras volver a ver esta guía, tocá “Ver el tour”, arriba. ¡Mucha suerte!",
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
  return Boolean(el && !el.hidden && el.getClientRects().length);
}
