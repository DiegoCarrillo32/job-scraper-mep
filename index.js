require("dotenv").config();
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const TARGET_URL = process.env.TARGET_URL;
// RUN_ONCE=1: scrape a single time and exit (used by GitHub Actions).
const RUN_ONCE = process.env.RUN_ONCE === "1";
// DRY_RUN=1: scrape and log matches, but don't send to Telegram or update the cache.
const DRY_RUN = process.env.DRY_RUN === "1";
// Telegram credentials come from the environment (never commit them to config.json).
const ENV_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const ENV_CHAT_ID = process.env.TELEGRAM_CHAT_ID;

if (!TARGET_URL || TARGET_URL === "https://example.com/jobs") {
  console.error(
    "Please set the actual TARGET_URL in the .env file or environment.",
  );
  process.exit(1);
}

// Read configurations
let configs = [];
try {
  const configData = fs.readFileSync("./config.json", "utf8");
  const parsed = JSON.parse(configData);
  configs = Array.isArray(parsed) ? parsed : [parsed];
} catch (err) {
  console.error("Could not read config.json:", err);
  process.exit(1);
}

let isRunning = false;
const startTime = Date.now();

// Keep track of notified jobs using a persistent cache file.
const CACHE_FILE = "./cache.json";
let notifiedJobs = new Set();
let lastClearedTime = Date.now();

function saveCache() {
  const payload = {
    lastCleared: lastClearedTime,
    jobs: Array.from(notifiedJobs),
  };
  fs.writeFileSync(CACHE_FILE, JSON.stringify(payload, null, 2));
}

function checkAndClearCache() {
  const oneDayMs = 24 * 60 * 60 * 1000;
  const now = Date.now();
  if (now - lastClearedTime >= oneDayMs) {
    console.log(
      `\n[${new Date().toISOString()}] 24 hours have passed since last cache clear. Clearing cache...`,
    );
    notifiedJobs.clear();
    lastClearedTime = now;
    saveCache();
  }
}

function loadCache() {
  if (fs.existsSync(CACHE_FILE)) {
    try {
      const data = fs.readFileSync(CACHE_FILE, "utf8");
      const parsed = JSON.parse(data);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        lastClearedTime = parsed.lastCleared || Date.now();
        notifiedJobs = new Set(parsed.jobs || []);
      } else if (Array.isArray(parsed)) {
        notifiedJobs = new Set(parsed);
        lastClearedTime = Date.now();
        saveCache(); // Upgrade format immediately
      }
    } catch (err) {
      console.error("Error reading cache.json:", err);
    }
  } else {
    saveCache();
  }
  checkAndClearCache();
}

// Initial load
loadCache();

// Helper to escape special HTML characters for Telegram message parsing
function escapeHtml(text) {
  if (!text) return "";
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

async function runBots() {
  loadCache();
  if (isRunning) {
    console.log(
      `\n[${new Date().toISOString()}] Scrape cycle already in progress, skipping.`,
    );
    return;
  }
  isRunning = true;
  console.log(`\n[${new Date().toISOString()}] Running job scrape bots...`);

  // Launch browser
  const launchOptions = {
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
    ],
  };
  const browser = await chromium.launch(launchOptions);
  let context = null;
  let page = null;

  try {
    // Reload configs dynamically to pick up any manual changes to config.json
    let currentConfigs = [];
    try {
      const configData = fs.readFileSync("./config.json", "utf8");
      const parsed = JSON.parse(configData);
      currentConfigs = Array.isArray(parsed) ? parsed : [parsed];
    } catch (err) {
      console.warn(
        "Could not read config.json during run, using startup config:",
        err.message,
      );
      currentConfigs = configs;
    }

    context = await browser.newContext({
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      viewport: { width: 1280, height: 720 },
      extraHTTPHeaders: {
        "Accept-Language": "es-CR,es;q=0.9,en;q=0.8",
      },
    });
    page = await context.newPage();

    // Bypass basic headless browser detection
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "webdriver", {
        get: () => undefined,
      });
    });

    // Navigate to target URL
    console.log(`-> Navigating to target URL: ${TARGET_URL}`);
    await page.goto(TARGET_URL, { waitUntil: "domcontentloaded" });

    // Wait for Blazor WebSocket to initialize and render the regional select dropdown
    console.log("   Waiting for regional select element to be visible...");
    await page.waitForSelector("#regionalSelect", { state: "visible", timeout: 15000 });

    // Wait until the select has loaded real options (more than just the placeholder)
    await page.waitForFunction(() => {
      const select = document.querySelector("#regionalSelect");
      return select && select.options.length > 1;
    }, { timeout: 15000 });

    // Extract all valid region options from the dropdown
    const regions = await page.evaluate(() => {
      const select = document.querySelector("#regionalSelect");
      if (!select) return [];
      return Array.from(select.options)
        .map((opt) => ({ value: opt.value, text: opt.innerText.trim() }))
        .filter((opt) => opt.value !== ""); // Exclude placeholder option
    });

    if (regions.length === 0) {
      throw new Error("No regional options found in the select dropdown. The page may have failed to load or initialize correctly.");
    }

    console.log(
      `   Found ${regions.length} region(s) in dropdown:`,
      regions.map((r) => r.text).join(", "),
    );

    // Verify Blazor is fully interactive by selecting the first region and waiting for the empty row text to change
    console.log("   Verifying Blazor interactivity by selecting the first region...");
    const firstRegion = regions[0];
    let isInteractive = false;

    for (let attempt = 1; attempt <= 3; attempt++) {
      console.log(`   [Attempt ${attempt}] Selecting region "${firstRegion.text}"...`);
      await page.selectOption("#regionalSelect", firstRegion.value);

      try {
        await page.waitForFunction(
          () => {
            const emptyRow = document.querySelector(".mud-table-empty-row");
            if (!emptyRow) return true;
            return !emptyRow.innerText.includes("Seleccione una Dirección Regional");
          },
          { timeout: 8000 }
        );
        isInteractive = true;
        console.log("   Blazor connection is live and interactive!");
        break;
      } catch (err) {
        console.log("   Table did not update, Blazor connection might not be ready yet. Retrying...");
        await page.waitForTimeout(2000);
      }
    }

    if (!isInteractive) {
      throw new Error("Blazor failed to become interactive after multiple attempts.");
    }

    for (const region of regions) {
      console.log(
        `\n   -> Processing Region: "${region.text}" (ID: ${region.value})`,
      );

      try {
        // Capture old table HTML to detect change
        const oldTableHtml = await page.evaluate(() => {
          const container = document.querySelector(".mud-table-container");
          return container ? container.innerHTML : "";
        });

        // Select option
        await page.selectOption("#regionalSelect", region.value);

        // Wait for table to update to the selected region
        try {
          await page.waitForFunction(
            ({ oldHtml, targetText }) => {
              const container = document.querySelector(".mud-table-container");
              const currentHtml = container ? container.innerHTML : "";

              // 1. If HTML changed and it shows empty row, it's updated (0 jobs)
              if (currentHtml !== oldHtml && document.querySelector(".mud-table-empty-row")) {
                return true;
              }

              // 2. Check if there are rows matching the selected region
              const rows = Array.from(document.querySelectorAll("tr"));
              for (const row of rows) {
                const regionalTd = row.querySelector('td[data-label="Dirección Regional"]');
                if (regionalTd) {
                  const tdText = regionalTd.innerText.toLowerCase().replace(/[^a-z0-9]/g, "");
                  const cleanTarget = targetText.toLowerCase().replace(/[^a-z0-9]/g, "");
                  if (tdText.includes(cleanTarget) || cleanTarget.includes(tdText)) {
                    return true;
                  }
                }
              }

              return false;
            },
            { oldHtml: oldTableHtml, targetText: region.text },
            { timeout: 10000 }
          );
        } catch (e) {
          // Fallback: wait a short fixed time if it timed out (e.g. empty-to-empty transition)
          await page.waitForTimeout(1500);
        }

        // Look for rows that match our criteria
        const rows = await page.$$("tr");
        console.log(
          `      Found ${rows.length} rows on the page. Inspecting data...`,
        );
        let foundJobs = [];

        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          const tds = await row.$$("td");

          if (tds.length === 0) continue; // Skip headers

          // Log row contents for debugging
          let rowData = [];
          for (let j = 0; j < tds.length; j++) {
            const text = await tds[j].innerText();
            rowData.push(`td[${j + 1}]: "${text.trim()}"`);
          }
          console.log(`      [Row ${i}] -> ${rowData.join(" | ")}`);

          // Get the specialty, region, and clase de puesto cells
          const especialidadTd = await row.$('td[data-label="Especialidad"]');
          if (!especialidadTd) continue;

          const specialtyText = (await especialidadTd.innerText()).trim();

          const regionalTd = await row.$('td[data-label="Dirección Regional"]');
          const regionalText = regionalTd
            ? (await regionalTd.innerText()).trim()
            : region.text;

          const clasePuestoTd = await row.$('td[data-label="Clase de Puesto"]');
          const clasePuestoText = clasePuestoTd
            ? (await clasePuestoTd.innerText()).trim()
            : "";

          // Check if it matches any configuration list
          for (const config of currentConfigs) {
            const targetSpecs =
              config.especialidades ||
              (config.filters && config.filters.Especialidad) ||
              [];
            const targetClases = config.clasesPuesto || [];

            const matchedSpecialty = targetSpecs.find((spec) =>
              specialtyText.toLowerCase().trim() === spec.toLowerCase().trim(),
            );

            const matchedClase = targetClases.find((clase) =>
              clasePuestoText.toLowerCase().trim() === clase.toLowerCase().trim(),
            );

            const hasSpecMatch = targetSpecs.length > 0 && matchedSpecialty;
            const hasClaseMatch = targetClases.length > 0 && matchedClase;

            if (hasSpecMatch || hasClaseMatch) {
              const vacanteTd = await row.$('td[data-label="Vacante"]');
              const vacanteId = vacanteTd
                ? (await vacanteTd.innerText()).trim()
                : null;

              const institucionTd = await row.$('td[data-label="Institución"]');
              const institucionText = institucionTd
                ? (await institucionTd.innerText()).trim()
                : "";

              const leccionesTd = await row.$('td[data-label="Lecciones"]');
              const leccionesText = leccionesTd
                ? (await leccionesTd.innerText()).trim()
                : "";

              const rigeTd = await row.$('td[data-label="Rige"]');
              const rigeText = rigeTd ? (await rigeTd.innerText()).trim() : "";

              const venceTd = await row.$('td[data-label="Vence"]');
              const venceText = venceTd ? (await venceTd.innerText()).trim() : "";

              const rowText = await row.innerText();

              foundJobs.push({
                vacanteId,
                rowText: rowText.trim(),
                telegramBotToken: ENV_BOT_TOKEN || config.telegramBotToken,
                telegramChatId: ENV_CHAT_ID || config.telegramChatId,
                regionalText,
                specialtyText,
                clasePuestoText,
                institucionText,
                leccionesText,
                rigeText,
                venceText,
              });
            }
          }
        }

        if (foundJobs.length > 0) {
          console.log(
            `      Found ${foundJobs.length} matching job(s) in region "${region.text}"!`,
          );
          for (const job of foundJobs) {
            const {
              vacanteId,
              rowText,
              telegramBotToken,
              telegramChatId,
              regionalText,
              specialtyText,
              clasePuestoText,
              institucionText,
              leccionesText,
            } = job;

            const cleanRegion = regionalText
              .toLowerCase()
              .replace(/[^a-z0-9]/g, "-")
              .replace(/-+/g, "-")
              .trim();
            const cleanSpecialty = specialtyText
              .toLowerCase()
              .replace(/[^a-z0-9]/g, "-")
              .replace(/-+/g, "-")
              .trim();
            const cleanClase = clasePuestoText
              .toLowerCase()
              .replace(/[^a-z0-9]/g, "-")
              .replace(/-+/g, "-")
              .trim();
            const cleanInstitucion = institucionText
              .toLowerCase()
              .replace(/[^a-z0-9]/g, "-")
              .replace(/-+/g, "-")
              .trim();
            const cleanLecciones = leccionesText
              .toLowerCase()
              .replace(/[^a-z0-9]/g, "-")
              .replace(/-+/g, "-")
              .trim();
            const cleanVacante = (vacanteId || "no_id").trim();
            
            // Build a fully unique ID incorporating school, lessons, and chat destination
            const jobId = `vacante-${cleanVacante}-${cleanRegion}-${cleanClase}-${cleanSpecialty}-${cleanInstitucion}-${cleanLecciones}-${telegramChatId}`;

            if (!notifiedJobs.has(jobId)) {
              if (DRY_RUN) {
                console.log(`      [DRY_RUN] Would notify: ${jobId}`);
                continue;
              }
              notifiedJobs.add(jobId);
              saveCache();

              // Build Telegram message in safe HTML format
              const htmlMessage =
                `🚨 <b>¡Nueva Vacante Encontrada!</b>\n\n` +
                `📍 <b>Región:</b> ${escapeHtml(regionalText)}\n` +
                `💼 <b>Clase de Puesto:</b> ${escapeHtml(clasePuestoText || "N/A")}\n` +
                `🎯 <b>Especialidad:</b> ${escapeHtml(specialtyText || "N/A")}\n\n` +
                `📝 <b>Detalles:</b>\n${escapeHtml(rowText)}\n\n` +
                `🔗 <b>Enlace:</b> <a href="${escapeHtml(TARGET_URL)}">${escapeHtml(TARGET_URL)}</a>`;

              console.log(
                `      Sending Telegram message to chat ${telegramChatId}...`,
              );
              try {
                const response = await fetch(
                  `https://api.telegram.org/bot${telegramBotToken}/sendMessage`,
                  {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      chat_id: telegramChatId,
                      text: htmlMessage,
                      parse_mode: "HTML",
                    }),
                    signal: AbortSignal.timeout(10000), // Timeout after 10 seconds
                  },
                );

                if (!response.ok) {
                  const errText = await response.text();
                  throw new Error(
                    `Telegram API returned status ${response.status}: ${errText}`,
                  );
                }
                console.log(`      Telegram message sent successfully.`);
              } catch (sendErr) {
                console.error(
                  `      Failed to send Telegram message:`,
                  sendErr.message,
                );
              }
            }
          }
        } else {
          console.log(`      No new jobs found in region "${region.text}".`);
        }
      } catch (regionError) {
        console.error(
          `      Error processing region "${region.text}":`,
          regionError.message,
        );
      }
    }

    if (page) await page.close();
  } catch (error) {
    console.error("Error during scraping cycle:", error.message);
    if (page && !page.isClosed()) {
      try {
        const screenshotPath = path.join(__dirname, "error-screenshot.png");
        const htmlPath = path.join(__dirname, "error-page.html");
        await page.screenshot({ path: screenshotPath, fullPage: true });
        const html = await page.content();
        fs.writeFileSync(htmlPath, html);
        console.log(`Saved debug files: ${screenshotPath} and ${htmlPath}`);
      } catch (err) {
        console.error(
          "Failed to capture error page screenshot/content:",
          err.message,
        );
      }
    }
  } finally {
    await browser.close();
    isRunning = false;
    console.log(`[${new Date().toISOString()}] Scrape cycle complete.`);

    if (RUN_ONCE) return;

    // Check if the bot has been running for more than an hour
    const uptimeMs = Date.now() - startTime;
    const oneHourMs = 60 * 60 * 1000;
    if (uptimeMs >= oneHourMs) {
      console.log(
        `\n[${new Date().toISOString()}] Bot has been running for 1 hour. Exiting process for auto-restart...`,
      );
      process.exit(0);
    }
  }
}

// Start bot
console.log("Starting Telegram Job Scraper Bot...");
if (RUN_ONCE) {
  runBots().then(() => process.exit(0));
} else {
  runBots();
  setInterval(runBots, 1 * 60 * 1000);
}
