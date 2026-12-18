// Everything the page needs to know about where things live.

export const REPO = "DiegoCarrillo32/job-scraper-mep";
export const BRANCH = "main";

export const POLL_MS = 60_000; // re-read the data every minute while the page is open
export const NEW_FOR_MS = 24 * 60 * 60 * 1000; // "Nueva" badge for 24 hours
export const LIVE_RESULT_MS = 5 * 60 * 1000; // after "Revisar ahora", show that result for 5 min

export const PDFJS_URL = "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.min.mjs";
export const PDFJS_WORKER_URL = "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.worker.min.mjs";

export const SESSION_IDLE_MS = 30 * 24 * 60 * 60 * 1000; // asks for the password again after 30 days without opening the page
