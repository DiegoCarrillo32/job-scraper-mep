# Vacantes para Mariana

Una página (GitHub Pages) donde Mariana ve las vacantes del portal del MEP, las ofertas de ane.cr (Agencia Nacional de Empleo, ahora Brete) que encajan con su CV y otras ofertas de trabajo, marca a cuáles ya aplicó, actualiza la lista con un botón, agrega los puestos que quiere que se busquen, sube su CV para que se marquen las vacantes que encajan con su perfil, y tiene un tour guiado que se puede volver a ver. Está pensada para el teléfono: las secciones están en una barra abajo (MEP, Otras, Apliqué, Mi búsqueda). Los íconos son de [Lucide](https://lucide.dev), dentro de `docs/index.html`.

- **Página:** https://diegocarrillo32.github.io/job-scraper-mep/
- **Portal del MEP:** https://apps.mep.go.cr/formulario?shem=rimspwouoe

Todo corre en GitHub Actions y GitHub Pages, gratis en un repo público. Como el repo es público, los datos se guardan **cifrados** y la página pide usuario y contraseña (ver [Contraseña](#contraseña)). Pages se configura en Settings → Pages → Deploy from a branch → `main` / `/docs`. Hay una función opcional en Vercel para revisar el MEP al momento (ver abajo).

## Cómo funciona

```
GitHub Actions (sin parar: cada corrida revisa 4 veces, una por minuto, y arranca la siguiente)
  └─ src/main.js ── scraper.js ── abre el portal del MEP con Playwright
                 └─ jobsFile.js ── escribe data/mep.json (solo si cambió) → se cifra → commit

GitHub Actions (cada 3 horas)
  └─ scripts/ane.mjs ── lee la lista pública de ane.cr (San José y Alajuela)
                     └─ escribe data/ane.json con las que encajan con el CV → se cifra → commit

Rutina externa (ofertas fuera del MEP) ── cifra las nuevas → data/externos-inbox/ → commit
  └─ externos.yml las agrega a data/externos.enc.json y avisa

GitHub Pages (rama main, carpeta /docs)
  ├─ pide usuario y contraseña, y con eso abre config.enc.json y data/*.enc.json (cada minuto)
  ├─ decide qué vacantes encajan (docs/js/matching.js) con las áreas de su CV
  └─ botón "Revisar el MEP ahora" ── api/refresh.js en Vercel (opcional)
```

El servidor solo junta datos crudos; decidir qué encaja con Mariana pasa en la página, porque depende de su CV, que vive en su navegador.

| Archivo | Qué hace |
|---|---|
| `config.json` | URL del portal, `refreshUrl` (la función de Vercel, vacía si no está), lo que Mariana pidió (`requested`), áreas de perfil (`profileAreas`) y las que se usan sin CV (`defaultAreas`). |
| `src/scraper.js` | Lee todas las vacantes del portal. Recibe la función que abre el navegador, así sirve en Actions y en Vercel. |
| `src/jobsFile.js` | Lee y escribe `data/mep.json`; mantiene `firstSeen` para marcar las nuevas. |
| `src/main.js` | Una revisión completa (Actions). |
| `scripts/check-loop.sh` | Lo usa Actions: repite la revisión cada minuto y hace commit si hay cambios. |
| `scripts/ane.mjs` | Lee la lista de ane.cr y guarda en `data/ane.json` las ofertas que encajan con el CV. |
| `scripts/notify.mjs` | Avisos al teléfono (ntfy) de trabajos nuevos que encajan. |
| `scripts/vault.mjs`, `scripts/vault-files.mjs` | Cifran y abren los datos en Actions (ver [Contraseña](#contraseña)). |
| `scripts/agregar-externos.mjs` | Cifra ofertas externas nuevas para `data/externos-inbox/`, sin la contraseña. |
| `api/refresh.js` + `vercel.json` | Función de Vercel para el botón "Revisar el MEP ahora". |
| `docs/index.html`, `docs/styles.css` | La página. |
| `docs/js/main.js` | Une todo: datos, vistas y botones. |
| `docs/js/data.js` | Lee los archivos cifrados del repo, los abre y llama a la función de Vercel. |
| `docs/js/vault.js` | El cifrado (PBKDF2 + AES-GCM), igual en la página y en Node. |
| `docs/js/login.js` | La pantalla de inicio de sesión y recordar la sesión 30 días sin uso. |
| `docs/js/matching.js` | `requested` (un puesto de su búsqueda), `related` (encaja con un área de su perfil) u `other`. |
| `docs/js/searches.js` | "Lo que busco en el MEP": la lista inicial (`config.json` `requested`) y los puestos que ella agrega, guardados en minúsculas. La lista inicial se compara exacta con la especialidad o el puesto (sin mayúsculas, tildes ni signos como "/" o ","); lo que ella agrega, por palabras: tienen que estar todas, en cualquier orden, sin contar "de", "del" y parecidas. |
| `docs/js/cv.js` | Lee el CV (PDF) en el navegador con pdf.js y guarda solo las áreas encontradas. |
| `docs/js/jobs.js`, `render.js`, `applied.js`, `tour.js` | Tarjetas, dibujo, "Ya apliqué" y el tour guiado. |
| `docs/js/settings.js` | Repo, rama y tiempos. |
| `.github/workflows/scrape.yml` | Las revisiones del MEP. Al terminar, cada corrida arranca la siguiente, y también `ane.yml` si su última corrida tiene más de 3 horas: el cron de GitHub nunca arrancó nada solo en este repo, así que queda solo de respaldo. Si dos corridas seguidas fallan, la cadena para (GitHub manda el correo); para volver a arrancarla: Actions → Revisar vacantes del MEP → Run workflow con `rounds` = 4. Tiene un keepalive semanal para este y `ane.yml`, porque GitHub apaga los cron de repos sin actividad a los 60 días. |
| `.github/workflows/ane.yml` | Revisa ane.cr cada 3 horas, avisa las nuevas y hace commit de `data/ane.enc.json`. |
| `.github/workflows/externos.yml` | Agrega las ofertas externas que llegan a `data/externos-inbox/` y las avisa. |
| `.github/workflows/vault.yml` | "Cifrar los datos": se corre una vez a mano para cifrar todo. |

## Contraseña

El repo y la página son públicos, así que un login solo en la página no alcanzaría: cualquiera podría leer los datos en GitHub. Por eso los datos se guardan cifrados y solo se abren con el usuario y la contraseña.

- La clave sale del usuario (sin importar mayúsculas ni espacios) y la contraseña con PBKDF2-SHA256 (600 000 vueltas) y cifra con AES-GCM de 256 bits (`docs/js/vault.js`). `vault.json` es público: tiene la sal y un "ok" cifrado para revisar el login, nada más.
- En el repo solo están `config.enc.json`, `data/mep.enc.json`, `data/ane.enc.json` y `data/externos.enc.json`. Las copias legibles (`config.json`, `data/*.json`) están en `.gitignore`: Actions las abre al empezar (`node scripts/vault.mjs open`) y las cifra antes de cada commit (`seal`). Si no cambió nada, el archivo cifrado queda igual, así que no hay commits de más.
- Actions usa los secretos del repo `APP_USER` y `APP_PASSWORD` (Settings → Secrets and variables → Actions). No están en ningún archivo.
- La página muestra solo el inicio de sesión hasta que el usuario y la contraseña abren los datos. Después guarda en el navegador la clave (nunca la contraseña) y la renueva en cada visita; si pasan 30 días sin abrir la página (`SESSION_IDLE_MS` en `docs/js/settings.js`), la vuelve a pedir. "Salir" la borra.
- **Primera vez:** crear los dos secretos y correr el workflow **Cifrar los datos** (Actions → Cifrar los datos → Run workflow). Crea `vault.json`, cifra todo y quita del repo los archivos legibles. Antes de eso, todo sigue funcionando sin cifrar.
- **Cambiar la contraseña:** hay que volver a cifrar todo con la nueva (abrir con la vieja, borrar `vault.json`, correr `setup` con la nueva y cambiar los secretos). No hay un comando para eso todavía.
- **Editar `config.json` a mano:** con `APP_USER` y `APP_PASSWORD` puestos en la terminal, `node scripts/vault.mjs open`, editar `config.json`, `node scripts/vault.mjs seal config.json` y hacer commit de `config.enc.json`.
- Lo que se subió antes de cifrar sigue en el historial de git.

### ane.cr

[ane.cr](https://www.ane.cr/Puesto) (la Agencia Nacional de Empleo, que se está pasando a Brete.cr) tiene la lista de empleos pública: título, ocupación, empresa, plazas, fecha y lugar, 10 por página y de la más nueva a la más vieja. Es HTML del servidor, así que `scripts/ane.mjs` la lee con `fetch`, sin navegador. Solo el detalle de cada oferta y el botón para aplicar piden cuenta, así que no hay enlace directo a cada una: "Ver y aplicar" abre la lista de ane.cr filtrada por la provincia y el área de la oferta, donde sale entre las primeras.

- Recorre las 30 áreas de ane.cr (`Cat`) en las provincias de `config.json` `ane.provincias` (San José y Alajuela), y después la provincia entera, porque algunas ofertas no tienen área (esas enlazan a la lista de la provincia). Son unas 230 páginas con una pausa entre cada una.
- Se queda con las que encajan con cualquier área de `profileAreas` o con un puesto de `requested` (`classifyText` en `docs/js/matching.js`). La página después muestra solo las de las áreas activas de Mariana y las que coinciden con lo que ella agregó.
- Las que ya no salen en ane.cr se quitan. Si alguna página falla, no escribe nada y quedan los datos anteriores.
- El `id` es un hash de empresa, título, ocupación, fecha y lugares (ane.cr no muestra un número de oferta sin cuenta).

### Por qué Playwright y no una API

El portal es una app **Blazor Server**: no tiene API JSON. La página se conecta al servidor por un websocket y el servidor manda la tabla ya armada cuando se elige una región. Además está detrás de Cloudflare. Por eso se usa un navegador real: el scraper elige cada región y espera a que el servidor deje de mandar actualizaciones (`QUIET_MS`) antes de leer la tabla. Cada celda trae su columna en `data-label`, así que no depende del orden de las columnas.

Por lo mismo, la página de Mariana **no puede** revisar el MEP desde su navegador (el MEP no lo permite desde otro sitio). Lo que hace es volver a leer los datos cada minuto mientras está abierta y avisar si aparece algo nuevo.

## Botón "Revisar el MEP ahora"

- **Sin Vercel** (`refreshUrl` vacío en `config.json`): vuelve a leer los datos del repo al momento. Actions ya revisa el MEP cada pocos minutos.
- **Con Vercel**: llama a `api/refresh.js`, que abre el portal con `@sparticuz/chromium` y devuelve las vacantes de ese momento (`{ checkedAt, jobs }`). No guarda nada ni usa tokens; guardar sigue siendo trabajo de Actions. La página muestra ese resultado 5 minutos. Contra abuso: solo GET, sin parámetros, y el CDN guarda la respuesta 60 s, así que el portal se revisa como mucho una vez por minuto aunque toquen el botón mil veces. Si la función falla, el botón vuelve a leer los datos del repo.

Para activarlo: en Vercel, **Add New → Project**, importar este repo (la configuración está en `vercel.json`) y desplegar. Después poner la URL en `config.json`, p. ej. `"refreshUrl": "https://job-scraper-mep.vercel.app/api/refresh"`, y si el dominio es otro, actualizar `ALLOWED_ORIGIN` en `api/refresh.js` solo si cambia la página.

## Avisos en el teléfono

Avisos con [ntfy](https://ntfy.sh): gratis, sin cuenta, y llegan aunque la página esté cerrada. Mariana instala la app ntfy y se suscribe al tema `ntfyTopic` de `config.json` (cifrado) (la página le muestra los pasos en **Mi búsqueda**). `scripts/notify.mjs` manda los avisos:

- **MEP:** `check-loop.sh` lo corre antes de cada commit de `data/mep.enc.json` y avisa las vacantes nuevas que coinciden con la lista inicial (`requested`) o con las áreas del CV en `defaultAreas`. Lo que Mariana agrega en su teléfono no llega al servidor, así que no cuenta para los avisos; para que cuente, agregarlo a `requested`.
- **ane.cr:** `.github/workflows/ane.yml` lo corre antes de cada commit de `data/ane.enc.json` y avisa las nuevas que encajan con `requested` o `defaultAreas`. La primera vez (cuando el archivo todavía no existe) no avisa nada.
- **Otras ofertas:** `.github/workflows/externos.yml` corre cuando llegan ofertas a `data/externos-inbox/` y avisa todas las nuevas (ya vienen elegidas para su CV).

Más de 3 nuevas a la vez van en un solo aviso. Tocar el aviso abre la página (`pageUrl`). El tema es público para quien sepa el nombre: no mandar datos personales por ahí. Si se vacía `ntfyTopic`, no se avisa nada.

## Cómo funciona (para Mariana)

La página tiene arriba un panel "¿Cómo funciona esta página?" que explica en palabras simples de dónde salen los trabajos, cada cuánto se revisan, qué hace "Ya apliqué" y qué pasa con sus datos. Si cambia algo de eso (por ejemplo la hora de la búsqueda diaria), actualizar ese texto en `docs/index.html`.

## Lo que busco en el MEP

En **Mi búsqueda**, Mariana ve la lista inicial (`requested` en `config.json`, lo que pidió al principio) y puede agregar puestos propios o quitar los que agregó. Lo suyo se guarda en su navegador (`localStorage` `busquedas-propias`), así que no hace falta ninguna llave de GitHub ni tocar el repo, y vale para ese teléfono o compu. Funciona porque el scraper guarda **todas** las vacantes de todas las regiones; la página decide cuáles son "Lo que buscás". Lo de la lista inicial tiene que ser igual a la Especialidad o la Clase de Puesto, sin contar signos: "Administración / Generalista" también encuentra "Administración, Generalista" o "Administración Generalista". Lo que ella agrega basta con que todas sus palabras estén en el puesto o la especialidad, en cualquier orden y sin contar "de" ni "del" ("labores de oficina" encuentra "Labores Varias De Oficina"). Nada de esto distingue tildes ni mayúsculas. Al escribir, la página sugiere los puestos que hay hoy en el MEP.

Para cambiar la lista inicial para todos los dispositivos, editar `requested` en `config.json` (cifrado, ver [Contraseña](#contraseña)).

## CV de Mariana

El repo es público, así que el CV **nunca** se sube. En **Mi búsqueda → Mi CV** Mariana elige su PDF; la página lo lee en su navegador con pdf.js, busca las palabras de cada área de `profileAreas` (`cvWords`) y guarda en `localStorage` solo el nombre del archivo, la fecha y los nombres de las áreas encontradas. Con esas áreas se marcan como "Relacionada con tu perfil" las vacantes cuyo puesto o especialidad contiene alguna de sus `jobWords`. Sin CV subido se usan `defaultAreas`. "Volver al CV original" borra lo guardado.

## Tour

Arranca solo la primera vez que se abre la página (`localStorage` `tour-visto`) y se vuelve a ver con el botón **"Ver el tour"**, arriba. Los pasos están en `docs/js/tour.js`; los que apuntan a algo que no se ve (p. ej. no hay tarjetas) se saltan.

## Datos

Estos son los archivos legibles; en el repo están cifrados como `*.enc.json`. `data/mep.json` lo escribe el bot. No editar a mano.

```json
{ "updatedAt": "ISO", "portalUrl": "…", "jobs": [
  { "id": "1574779", "vacancy": "1574779", "region": "…", "position": "Clase de Puesto", "specialty": "Especialidad",
    "school": "Institución", "lessons": "0", "startsOn": "01/02/2027", "endsOn": "31/01/2032",
    "firstSeen": "ISO" } ] }
```

`data/externos.json` son ofertas fuera del MEP:

```json
{ "jobs": [
  { "id": "texto único y estable, p. ej. dominio + id de la oferta",
    "title": "Asistente administrativa", "company": "Empresa", "location": "Alajuela",
    "url": "https://… (la oferta)", "applyUrl": "https://… (opcional, para aplicar)",
    "source": "elempleo.com", "addedAt": "2026-12-18T07:30:00-06:00" } ] }
```

Para agregar ofertas externas no hace falta la contraseña: se cifran con la llave pública de `vault.json` y se suben a `data/externos-inbox/`. `.github/workflows/externos.yml` las agrega al inicio (sin repetir `id`), quita las de más de 30 días, avisa las nuevas y borra el archivo del buzón. Con Node 22 y la API de GitHub:

```bash
REPO=DiegoCarrillo32/job-scraper-mep
RAW="Accept: application/vnd.github.raw+json"
gh api -H "$RAW" "repos/$REPO/contents/scripts/agregar-externos.mjs" > agregar-externos.mjs
gh api -H "$RAW" "repos/$REPO/contents/vault.json" > vault.json
# nuevas.json: una lista [ {id, title, company, location, url, source, addedAt}, … ] solo con las nuevas
node agregar-externos.mjs vault.json nuevas.json > sobre.json
gh api -X PUT "repos/$REPO/contents/data/externos-inbox/$(date +%Y%m%d-%H%M%S).json" \
  -f message="Agregar ofertas externas" -f branch=main -f content="$(base64 -w0 sobre.json)"
```

Si alguien sube un `data/externos.json` legible (la forma vieja), el workflow también lo toma, lo cifra y lo quita, pero queda en el historial.

Los enlaces deben empezar con `https://` (la página no muestra otros). El repo es público: no poner datos personales de Mariana.

"Ya apliqué" se guarda solo en el navegador de Mariana (`localStorage`), no en el repo, así que no es público y no se comparte entre dispositivos.

## Correr local

```bash
npm ci
npx playwright install chromium
npm run dry-run   # revisa el portal y muestra el resultado sin escribir
npm start         # igual, y actualiza data/mep.json
```

Con los datos cifrados, primero `node scripts/vault.mjs open` (con `APP_USER` y `APP_PASSWORD` en la terminal). Para ver la página local, servir la carpeta `docs/` (p. ej. `npx serve docs`); lee los datos de `main` en GitHub y pide el login.

## Cambiar qué busca

Editar `config.json` (ver [Contraseña](#contraseña) para abrirlo y volver a cifrarlo): `requested` son los puestos que Mariana pidió (coincidencia exacta con la Especialidad o la Clase de Puesto, sin contar signos). Cada área de `profileAreas` tiene `label` (lo que ve Mariana), `cvWords` (palabras que la detectan en el CV) y `jobWords` (partes de palabras en el puesto o la especialidad, sin tildes ni mayúsculas, p. ej. `"secretari"` cubre secretaria y secretariado).
