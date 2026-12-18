// Keeps the data in the repo encrypted (see docs/js/vault.js). Used by the workflows.
// The user name and password come from the repo secrets APP_USER and APP_PASSWORD.
//
//   node scripts/vault.mjs setup         once: creates vault.json and encrypts everything
//   node scripts/vault.mjs open          *.enc.json -> readable files (config.json, data/*.json)
//   node scripts/vault.mjs seal [file…]  readable files -> *.enc.json (only the ones that changed)
//   node scripts/vault.mjs inbox         adds data/externos-inbox/* and a plain data/externos.json
//                                        to data/externos.enc.json and sends the phone alerts
//
// The readable files are in .gitignore, so they never get committed. Before setup
// (no vault.json yet) open and seal do nothing and the files stay as they were.
// To change config.json by hand: set APP_USER and APP_PASSWORD, run open, edit
// config.json, run seal config.json and commit config.enc.json.

import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { decryptJson, decryptText, encryptText, newVault, openEnvelope } from "../docs/js/vault.js";
import { FILES, VAULT_FILE, git, hasVault, login, readJson, vaultKey, writeJson } from "./vault-files.mjs";
import { alert } from "./notify.mjs";

const INBOX_DIR = "data/externos-inbox";
const KEEP_EXTERNAL_MS = 30 * 24 * 60 * 60 * 1000;

async function setup() {
  if (hasVault()) throw new Error("vault.json ya existe.");
  const { user, password } = login();
  const { vault, key } = await newVault(user, password);
  writeJson(VAULT_FILE, vault);
  for (const [plain, enc] of Object.entries(FILES)) {
    if (!existsSync(plain)) continue;
    writeJson(enc, await encryptText(key, readFileSync(plain, "utf8")));
    git("rm", "-q", "--cached", "--ignore-unmatch", plain);
    console.log(`${plain} -> ${enc}`);
  }
}

async function open() {
  if (!hasVault()) return console.log("Los datos todavía no están cifrados.");
  const key = await vaultKey();
  for (const [plain, enc] of Object.entries(FILES)) {
    if (existsSync(enc)) writeFileSync(plain, await decryptText(key, readJson(enc)));
  }
}

/** Encrypts the readable files that changed. Returns the encrypted files written. */
async function seal(plains = Object.keys(FILES)) {
  if (!hasVault()) return [];
  const key = await vaultKey();
  const written = [];
  for (const plain of plains) {
    const enc = FILES[plain];
    if (!enc) throw new Error(`${plain} no es un archivo de datos`);
    if (!existsSync(plain)) continue;
    const text = readFileSync(plain, "utf8");
    // Same content: keep the old file, so nothing gets committed (each encryption looks different).
    if (existsSync(enc) && (await decryptText(key, readJson(enc)).catch(() => null)) === text) continue;
    writeJson(enc, await encryptText(key, text));
    written.push(enc);
  }
  return written;
}

/** Offers sent to the inbox (encrypted) or in a plain data/externos.json committed by the old way. */
async function inbox() {
  const key = await vaultKey();
  const vault = readJson(VAULT_FILE);
  const plain = "data/externos.json";
  const enc = FILES[plain];

  const current = existsSync(enc) ? await decryptJson(key, readJson(enc)) : { jobs: [] };
  const incoming = [];
  const handled = [];
  if (git("ls-files", plain).trim()) {
    incoming.push(...JSON.parse(git("show", `HEAD:${plain}`)).jobs);
    git("rm", "-q", "--cached", plain); // stays only encrypted
  }
  const inboxFiles = existsSync(INBOX_DIR) ? readdirSync(INBOX_DIR).filter((f) => f.endsWith(".json")) : [];
  for (const name of inboxFiles.sort()) {
    const file = `${INBOX_DIR}/${name}`;
    try {
      incoming.push(...(await openEnvelope(key, vault, readJson(file))));
    } catch (err) {
      console.log(`::warning::No se pudo abrir ${file}: ${err.message}`);
    }
    handled.push(file);
  }

  const known = new Set(current.jobs.map((j) => j.id));
  const added = [];
  for (const job of incoming) {
    if (!job?.id || known.has(job.id)) continue;
    known.add(job.id);
    added.push(job);
  }
  const cutoff = Date.now() - KEEP_EXTERNAL_MS;
  const fresh = (j) => !j.addedAt || new Date(j.addedAt) >= cutoff;
  const jobs = [...added, ...current.jobs].filter(fresh);
  writeJson(plain, { ...current, jobs });
  await seal([plain]);
  for (const file of handled) git("rm", "-q", "--ignore-unmatch", file);
  const addedFresh = added.filter(fresh);
  console.log(`Externas: ${addedFresh.length} nuevas, ${jobs.length} en total.`);

  writeFileSync("config.json", await decryptText(key, readJson(FILES["config.json"])));
  await alert("externos", addedFresh, readJson("config.json"));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [command, ...files] = process.argv.slice(2);
  const commands = { setup, open, seal: () => seal(files.length ? files : undefined), inbox };
  if (!commands[command]) {
    console.error("Uso: node scripts/vault.mjs setup|open|seal [archivo…]|inbox");
    process.exit(1);
  }
  await commands[command]();
}
