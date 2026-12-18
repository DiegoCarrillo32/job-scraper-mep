// The login. Nothing in the repo can be read without the user name and password
// (see vault.js). After a good login the page keeps the key (never the password) in
// this browser, so she doesn't type it every time. Every visit renews it; after
// SESSION_IDLE_MS without opening the page, it asks again. "Salir" forgets it.

import { SESSION_IDLE_MS } from "./settings.js";
import { load, save } from "./storage.js";
import { fetchRepoJson } from "./data.js";
import { deriveKey, exportKey, importKey, keyOpens } from "./vault.js";

const SESSION_KEY = "sesion";

/** The remembered key if it is still valid, renewing it; otherwise null. */
export async function rememberedKey() {
  const session = load(SESSION_KEY, null);
  if (!session?.key || Date.now() - session.lastUsed > SESSION_IDLE_MS) return forget();
  try {
    const key = await importKey(session.key);
    if (!(await keyOpens(key, await fetchRepoJson("vault.json")))) return forget(); // password changed
    touch();
    return key;
  } catch {
    return null; // offline or GitHub didn't answer: ask again (keep the session for next time)
  }
}

/** Renews the session (the clock of SESSION_IDLE_MS starts again). */
export function touch() {
  const session = load(SESSION_KEY, null);
  if (session) save(SESSION_KEY, { ...session, lastUsed: Date.now() });
}

export function forget() {
  localStorage.removeItem(SESSION_KEY);
  return null;
}

/** Shows the login form until a user name and password open the data. Resolves with the key. */
export function askLogin(form, message) {
  form.hidden = false;
  return new Promise((resolve) => {
    form.addEventListener("submit", async function onSubmit(event) {
      event.preventDefault();
      const button = form.querySelector("button");
      button.disabled = true;
      message.textContent = "Revisando…";
      try {
        const vault = await fetchRepoJson("vault.json");
        const key = await deriveKey(form.elements.user.value, form.elements.password.value, vault);
        if (!(await keyOpens(key, vault))) {
          message.textContent = "Usuario o contraseña incorrectos.";
          return;
        }
        save(SESSION_KEY, { key: await exportKey(key), lastUsed: Date.now() });
        form.reset();
        form.removeEventListener("submit", onSubmit);
        form.hidden = true;
        message.textContent = "";
        resolve(key);
      } catch {
        message.textContent = "No se pudo revisar. Revisá la conexión e intentá de nuevo.";
      } finally {
        button.disabled = false;
      }
    });
  });
}
