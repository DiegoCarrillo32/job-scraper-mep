# Vacantes para Mariana

Una página (GitHub Pages) donde Mariana ve las vacantes del portal del MEP y otras ofertas de trabajo, y marca a cuáles ya aplicó.

- **Página:** https://diegocarrillo32.github.io/job-scraper-mep/
- **Portal del MEP:** https://apps.mep.go.cr/formulario?shem=rimspwouoe

No hay servidor: todo corre en GitHub Actions y GitHub Pages, gratis en un repo público. Pages se configura en Settings → Pages → Deploy from a branch → `main` / `/docs`.

## Cómo funciona

```
GitHub Actions (cada 5 min, revisa 4 veces, una por minuto)
  └─ src/main.js ── scraper.js ── abre el portal del MEP con Playwright
                 ├─ matching.js ── clasifica cada vacante según config.json
                 └─ jobsFile.js ── escribe data/mep.json (solo si cambió) → commit

Rutina externa (ofertas fuera del MEP) ── escribe data/externos.json → commit

GitHub Pages (rama main, carpeta /docs) ── lee data/mep.json y data/externos.json del repo cada minuto
```

| Archivo | Qué hace |
|---|---|
| `config.json` | URL del portal, especialidades y clases de puesto que Mariana pidió (`requested`), y palabras de su perfil (`relatedKeywords`). |
| `src/scraper.js` | Lee todas las vacantes del portal. |
| `src/matching.js` | `requested` (lo que pidió), `related` (contiene una palabra de su perfil) u `other`. |
| `src/jobsFile.js` | Lee y escribe `data/mep.json`; mantiene `firstSeen` para marcar las nuevas. |
| `src/main.js` | Una revisión completa. |
| `scripts/check-loop.sh` | Lo usa Actions: repite la revisión cada minuto y hace commit si hay cambios. |
| `docs/` | La página: `index.html`, `app.js`, `styles.css`. |
| `.github/workflows/scrape.yml` | Programa las revisiones (y un keepalive semanal, porque GitHub apaga los cron de repos sin actividad a los 60 días). |

### Por qué Playwright y no una API

El portal es una app **Blazor Server**: no tiene API JSON. La página se conecta al servidor por un websocket y el servidor manda la tabla ya armada cuando se elige una región. Además está detrás de Cloudflare. Por eso se usa un navegador real: el scraper elige cada región y espera a que el servidor deje de mandar actualizaciones (`QUIET_MS`) antes de leer la tabla. Cada celda trae su columna en `data-label`, así que no depende del orden de las columnas.

Por lo mismo, la página de Mariana **no puede** revisar el MEP desde su navegador (el MEP no lo permite desde otro sitio). Lo que hace es volver a leer los datos cada minuto mientras está abierta y avisar si aparece algo nuevo.

## Datos

`data/mep.json` lo escribe el bot. No editar a mano.

```json
{ "updatedAt": "ISO", "portalUrl": "…", "jobs": [
  { "id": "1574779", "vacancy": "1574779", "region": "…", "position": "Clase de Puesto", "specialty": "Especialidad",
    "school": "Institución", "lessons": "0", "startsOn": "01/02/2027", "endsOn": "31/01/2032",
    "match": "requested | related | other", "firstSeen": "ISO" } ] }
```

`data/externos.json` son ofertas fuera del MEP:

```json
{ "jobs": [
  { "id": "texto único y estable, p. ej. dominio + id de la oferta",
    "title": "Asistente administrativa", "company": "Empresa", "location": "Alajuela",
    "url": "https://… (la oferta)", "applyUrl": "https://… (opcional, para aplicar)",
    "source": "elempleo.com", "addedAt": "2026-12-18T07:30:00-06:00" } ] }
```

Para agregar ofertas externas: leer el archivo, agregar las nuevas al inicio de `jobs` (sin repetir `id`), quitar las que tengan más de 30 días, y guardarlo en `main` con un commit. Por la API de GitHub:

```bash
REPO=DiegoCarrillo32/job-scraper-mep
gh api "repos/$REPO/contents/data/externos.json" > /tmp/ext.json        # trae content (base64) y sha
SHA=$(jq -r .sha /tmp/ext.json); jq -r .content /tmp/ext.json | base64 -d > externos.json
# … editar externos.json …
gh api -X PUT "repos/$REPO/contents/data/externos.json" \
  -f message="Agregar ofertas externas" -f branch=main -f sha="$SHA" \
  -f content="$(base64 -w0 externos.json)"
```

Los enlaces deben empezar con `https://` (la página no muestra otros). El repo es público: no poner datos personales de Mariana.

"Ya apliqué" se guarda solo en el navegador de Mariana (`localStorage`), no en el repo, así que no es público y no se comparte entre dispositivos.

## Correr local

```bash
npm ci
npx playwright install chromium
npm run dry-run   # revisa el portal y muestra el resultado sin escribir
npm start         # igual, y actualiza data/mep.json
```

Para ver la página local, servir la carpeta `docs/` (p. ej. `npx serve docs`); lee los datos de `main` en GitHub.

## Cambiar qué busca

Editar `config.json`: `requested` son los puestos que Mariana pidió (coincidencia exacta con la Especialidad o la Clase de Puesto); `relatedKeywords` son partes de palabras de su perfil (sin tildes ni mayúsculas, p. ej. `"secretari"` cubre secretaria y secretariado).
