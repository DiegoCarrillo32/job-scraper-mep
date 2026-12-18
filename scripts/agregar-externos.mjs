// Encrypts new offers for data/externos-inbox/, so the daily search of other offers can
// add them without the password. Self-contained: it only needs this file and vault.json.
//
//   node agregar-externos.mjs vault.json nuevas.json > sobre.json
//
// nuevas.json is an array of offers ({ id, title, company, location, url, source, addedAt }).
// Commit sobre.json as data/externos-inbox/<date>.json on main. The workflow
// .github/workflows/externos.yml adds them to data/externos.enc.json, skips the ones
// already there, removes offers older than 30 days and sends the phone alerts.

import { readFileSync } from "node:fs";

const subtle = globalThis.crypto.subtle;
const toB64 = (bytes) => Buffer.from(bytes).toString("base64");

const [vaultFile, offersFile] = process.argv.slice(2);
if (!vaultFile || !offersFile) {
  console.error("Uso: node agregar-externos.mjs vault.json nuevas.json > sobre.json");
  process.exit(1);
}
const vault = JSON.parse(readFileSync(vaultFile, "utf8"));
const offers = JSON.parse(readFileSync(offersFile, "utf8"));
if (!Array.isArray(offers)) throw new Error("nuevas.json tiene que ser una lista de ofertas");

const RSA = { name: "RSA-OAEP", hash: "SHA-256" };
const publicKey = await subtle.importKey("jwk", vault.inboxPublicKey, RSA, false, ["encrypt"]);
const raw = crypto.getRandomValues(new Uint8Array(32));
const aes = await subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt"]);
const iv = crypto.getRandomValues(new Uint8Array(12));
const data = await subtle.encrypt({ name: "AES-GCM", iv }, aes, new TextEncoder().encode(JSON.stringify(offers)));
const envelope = { v: 1, key: toB64(await subtle.encrypt(RSA, publicKey, raw)), iv: toB64(iv), data: toB64(data) };
console.log(JSON.stringify(envelope));
