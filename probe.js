// TEMP: investigate how the MEP page loads its data. Removed before merge.
const { chromium } = require("playwright");
(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on("request", (r) => {
    if (!/\.(js|css|png|woff2?|svg|ico)(\?|$)/.test(r.url()))
      console.log(`REQ ${r.method()} ${r.resourceType()} ${r.url().slice(0, 160)}`);
  });
  page.on("websocket", (ws) => {
    console.log("WS open", ws.url().slice(0, 160));
    let n = 0;
    ws.on("framereceived", (f) => {
      n++;
      const p = typeof f.payload === "string" ? f.payload : f.payload.toString("latin1");
      if (n <= 40) console.log(`WS<- #${n} len=${p.length} ${JSON.stringify(p.slice(0, 200))}`);
    });
    ws.on("framesent", (f) => {
      const p = typeof f.payload === "string" ? f.payload : f.payload.toString("latin1");
      console.log(`WS-> len=${p.length} ${JSON.stringify(p.slice(0, 300))}`);
    });
  });
  await page.goto(process.env.TARGET_URL, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.querySelector("#regionalSelect")?.options.length > 1, null, { timeout: 30000 });
  console.log("ready after", Date.now() - t0, "ms");
  const opts = await page.$$eval("#regionalSelect option", (o) => o.map((x) => `${x.value}=${x.textContent.trim()}`));
  console.log("OPTIONS", opts.length, opts.join(" | "));
  const selects = await page.$$eval("select, input, button", (els) => els.map((e) => `${e.tagName}#${e.id}.${e.className.toString().slice(0,40)} "${(e.textContent||e.value||"").trim().slice(0,40)}"`));
  console.log("CONTROLS", selects.join("\n  "));
  const first = opts.find((o) => !o.startsWith("="))?.split("=")[0];
  const t1 = Date.now();
  await page.selectOption("#regionalSelect", first);
  await page.waitForTimeout(4000);
  const rows = await page.$$eval("tbody tr", (r) => r.length);
  console.log("rows after select", rows, "in", Date.now() - t1, "ms");
  const pager = await page.$$eval(".mud-table-pagination, .mud-table-pagination-caption, [class*=pagination]", (e) => e.map((x) => x.textContent.trim().slice(0, 120)));
  console.log("PAGINATION", JSON.stringify(pager));
  // Does an empty value or all-option exist?
  await browser.close();
})();
