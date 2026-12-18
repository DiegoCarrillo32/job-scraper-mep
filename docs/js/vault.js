// Encryption of the data files, shared by the page (browser) and the scripts (Node 22).
// Both have the same Web Crypto API (crypto.subtle).
//
// vault.json (public) holds the salt and an encrypted "ok" to check a login.
// The key comes from the user name and password: PBKDF2-SHA256 -> AES-GCM 256.
// An encrypted file is { "v": 1, "iv": base64, "data": base64 }.
// Without the user name and password nothing in the repo can be read.
//
// The "inbox" lets the daily search of other offers add offers without the password:
// it encrypts them with vault.json's public key (scripts/agregar-externos.mjs), and only
// a holder of the password can open them (the private key is stored encrypted in vault.json).

const subtle = globalThis.crypto.subtle;
const ITERATIONS = 600_000;
const CHECK = "ok";

export function toB64(bytes) {
  const all = new Uint8Array(bytes);
  let text = "";
  for (let i = 0; i < all.length; i += 0x8000) text += String.fromCharCode(...all.subarray(i, i + 0x8000));
  return btoa(text);
}
export const fromB64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const randomBytes = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));

/** The same user name works with any capitals or spaces around it. */
const loginText = (user, password) => `${user.trim().toLowerCase()}\n${password}`;

export async function deriveKey(user, password, vault) {
  const material = await subtle.importKey("raw", new TextEncoder().encode(loginText(user, password)), "PBKDF2", false, ["deriveKey"]);
  return subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: fromB64(vault.salt), iterations: vault.iterations },
    material,
    { name: "AES-GCM", length: 256 },
    true, // exportable, so the page can remember it (never the password)
    ["encrypt", "decrypt"],
  );
}

export const exportKey = async (key) => toB64(await subtle.exportKey("raw", key));
export const importKey = (b64) => subtle.importKey("raw", fromB64(b64), "AES-GCM", true, ["encrypt", "decrypt"]);

export async function encryptText(key, text) {
  const iv = randomBytes(12);
  const data = await subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(text));
  return { v: 1, iv: toB64(iv), data: toB64(data) };
}

/** Throws when the key is wrong or the file was changed. */
export async function decryptText(key, box) {
  const plain = await subtle.decrypt({ name: "AES-GCM", iv: fromB64(box.iv) }, key, fromB64(box.data));
  return new TextDecoder().decode(plain);
}

export const encryptJson = (key, value) => encryptText(key, JSON.stringify(value, null, 2) + "\n");
export const decryptJson = async (key, box) => JSON.parse(await decryptText(key, box));

/** True when the key opens this vault (right user name and password). */
export async function keyOpens(key, vault) {
  try {
    return (await decryptText(key, vault.check)) === CHECK;
  } catch {
    return false;
  }
}

const RSA = { name: "RSA-OAEP", hash: "SHA-256" };

/** A new vault for a user name and password. Used once, by scripts/vault.mjs setup. */
export async function newVault(user, password) {
  const vault = { v: 1, iterations: ITERATIONS, salt: toB64(randomBytes(16)) };
  const key = await deriveKey(user, password, vault);
  vault.check = await encryptText(key, CHECK);
  const pair = await subtle.generateKey({ ...RSA, modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]) }, true, ["encrypt", "decrypt"]);
  vault.inboxPublicKey = await subtle.exportKey("jwk", pair.publicKey);
  vault.inboxPrivateKey = await encryptText(key, JSON.stringify(await subtle.exportKey("jwk", pair.privateKey)));
  return { vault, key };
}

/** Opens an inbox envelope ({ v, key, iv, data }, see scripts/agregar-externos.mjs). */
export async function openEnvelope(key, vault, envelope) {
  const jwk = JSON.parse(await decryptText(key, vault.inboxPrivateKey));
  const privateKey = await subtle.importKey("jwk", jwk, RSA, false, ["decrypt"]);
  const raw = await subtle.decrypt(RSA, privateKey, fromB64(envelope.key));
  const aes = await subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  return JSON.parse(await decryptText(aes, envelope));
}
