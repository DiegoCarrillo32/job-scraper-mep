// Shared by scripts/vault.mjs and scripts/notify.mjs: where the encrypted files are and
// how to open them with the repo secrets APP_USER and APP_PASSWORD.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { decryptJson, deriveKey, keyOpens } from "../docs/js/vault.js";

export const VAULT_FILE = "vault.json";
export const FILES = {
  "config.json": "config.enc.json",
  "data/mep.json": "data/mep.enc.json",
  "data/ane.json": "data/ane.enc.json",
  "data/externos.json": "data/externos.enc.json",
};
export const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
export const writeJson = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + "\n");
export const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });

export const hasVault = () => existsSync(VAULT_FILE);

export function login() {
  const { APP_USER: user, APP_PASSWORD: password } = process.env;
  if (!user || !password) throw new Error("Faltan los secretos APP_USER y APP_PASSWORD del repo.");
  return { user, password };
}

let cachedKey;
/** The key from APP_USER and APP_PASSWORD. Throws when they don't open vault.json. */
export async function vaultKey() {
  if (cachedKey) return cachedKey;
  const { user, password } = login();
  const vault = readJson(VAULT_FILE);
  const key = await deriveKey(user, password, vault);
  if (!(await keyOpens(key, vault))) throw new Error("APP_USER y APP_PASSWORD no abren vault.json.");
  return (cachedKey = key);
}

/** A data file's jobs as they were at a git ref, encrypted or not; null when it wasn't there. */
export async function jobsAt(ref, plainFile) {
  try {
    if (hasVault()) return (await decryptJson(await vaultKey(), JSON.parse(git("show", `${ref}:${FILES[plainFile]}`)))).jobs;
  } catch {
    // not encrypted at that ref yet: try the readable file
  }
  try {
    return JSON.parse(git("show", `${ref}:${plainFile}`)).jobs;
  } catch {
    return null;
  }
}
