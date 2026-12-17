/** Lowercase, no accents, single spaces: "Administración  De RR.HH." -> "administracion de rr.hh." */
export function normalize(text) {
  return (text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
