// Diagramas de acordes para guitarra y piano (se abren al tocar un acorde en la hoja)
const NOTAS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const LATINAS = { Do: "C", Re: "D", Mi: "E", Fa: "F", Sol: "G", La: "A", Si: "B" };
const NOMBRES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

// Separa un acorde escrito ("F#m7", "Rem", "G/B") en raíz, tipo y bajo
export function leerAcorde(txt) {
  const t = String(txt || "").trim().replace(/[()]/g, "");
  const m = t.match(/^(Do|Re|Mi|Fa|Sol|La|Si|[A-G])([#b♯♭]?)([^/]*)(?:\/(Do|Re|Mi|Fa|Sol|La|Si|[A-G])([#b♯♭]?))?$/);
  if (!m) return null;
  const nota = (l, a) => (NOTAS[LATINAS[l] || l] + (a === "#" || a === "♯" ? 1 : a === "b" || a === "♭" ? -1 : 0) + 12) % 12;
  return { raiz: nota(m[1], m[2]), tipo: tipoDe(m[3]), bajo: m[4] ? nota(m[4], m[5]) : null, texto: t };
}
function tipoDe(q) {
  q = (q || "").replace(/\s/g, "");
  if (/^(maj7|M7|7M|Maj7|Δ7?)$/.test(q)) return "maj7";
  if (/^(m7b5|ø7?|-7b5)$/.test(q)) return "m7b5";
  if (/^(dim7|°7|o7)$/.test(q)) return "dim7";
  if (/^(dim|°|o)$/.test(q)) return "dim";
  if (/^(aug|\+|\+5)$/.test(q)) return "aug";
  if (/^(sus4?|4)$/.test(q)) return "sus4";
  if (/^(sus2|2)$/.test(q)) return "sus2";
  if (/^(add9|add2)$/.test(q)) return "add9";
  if (/^(m|min|-)$/.test(q)) return "m";
  if (/^(m7|min7|-7)$/.test(q)) return "m7";
  if (/^(m6|min6)$/.test(q)) return "m6";
  if (/^(m9|min9)$/.test(q)) return "m7";
  if (/^6$/.test(q)) return "6";
  if (/^(7|9|11|13|7sus4)$/.test(q)) return q === "7sus4" ? "sus4" : "7";
  if (q === "") return "";
  return /^m/.test(q) ? (/7/.test(q) ? "m7" : "m") : /7/.test(q) ? "7" : "";
}
const INTERVALOS = { "": [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], sus4: [0, 5, 7], sus2: [0, 2, 7],
  dim: [0, 3, 6], dim7: [0, 3, 6, 9], aug: [0, 4, 8], add9: [0, 4, 7, 14], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9], m7b5: [0, 3, 6, 10] };

// Posiciones abiertas comunes (cuerda 6 a 1; -1 = no se toca)
const ABIERTOS = {
  "0:": [-1, 3, 2, 0, 1, 0], "0:maj7": [-1, 3, 2, 0, 0, 0], "0:7": [-1, 3, 2, 3, 1, 0], "0:add9": [-1, 3, 2, 0, 3, 0], "0:sus4": [-1, 3, 3, 0, 1, 1],
  "2:": [-1, -1, 0, 2, 3, 2], "2:m": [-1, -1, 0, 2, 3, 1], "2:7": [-1, -1, 0, 2, 1, 2], "2:m7": [-1, -1, 0, 2, 1, 1], "2:maj7": [-1, -1, 0, 2, 2, 2], "2:sus4": [-1, -1, 0, 2, 3, 3], "2:sus2": [-1, -1, 0, 2, 3, 0],
  "4:": [0, 2, 2, 1, 0, 0], "4:m": [0, 2, 2, 0, 0, 0], "4:7": [0, 2, 0, 1, 0, 0], "4:m7": [0, 2, 0, 0, 0, 0], "4:sus4": [0, 2, 2, 2, 0, 0], "4:maj7": [0, 2, 1, 1, 0, 0],
  "5:maj7": [-1, -1, 3, 2, 1, 0],
  "7:": [3, 2, 0, 0, 0, 3], "7:7": [3, 2, 0, 0, 0, 1], "7:maj7": [3, 2, 0, 0, 0, 2], "7:sus4": [3, 3, 0, 0, 1, 3], "7:add9": [3, 0, 0, 2, 0, 3],
  "9:": [-1, 0, 2, 2, 2, 0], "9:m": [-1, 0, 2, 2, 1, 0], "9:7": [-1, 0, 2, 0, 2, 0], "9:m7": [-1, 0, 2, 0, 1, 0], "9:maj7": [-1, 0, 2, 1, 2, 0], "9:sus4": [-1, 0, 2, 2, 3, 0], "9:sus2": [-1, 0, 2, 2, 0, 0],
  "11:7": [-1, 2, 1, 2, 0, 2]
};
// Formas con cejilla: raíz en la 6.ª cuerda (forma de Mi) o en la 5.ª (forma de La); null = no se toca
const FORMA_MI = { "": [0, 2, 2, 1, 0, 0], m: [0, 2, 2, 0, 0, 0], 7: [0, 2, 0, 1, 0, 0], m7: [0, 2, 0, 0, 0, 0], sus4: [0, 2, 2, 2, 0, 0], maj7: [0, null, 1, 1, 0, null], 6: [0, null, 1, 1, 2, null], m6: [0, null, 1, 0, 2, null] };
const FORMA_LA = { "": [null, 0, 2, 2, 2, 0], m: [null, 0, 2, 2, 1, 0], 7: [null, 0, 2, 0, 2, 0], m7: [null, 0, 2, 0, 1, 0], maj7: [null, 0, 2, 1, 2, 0], sus4: [null, 0, 2, 2, 3, 0], sus2: [null, 0, 2, 2, 0, 0],
  dim: [null, 0, 1, 2, 1, null], m7b5: [null, 0, 1, 0, 1, null], dim7: [null, 0, 1, 2, 1, 2], aug: [null, 0, 3, 2, 2, 1], add9: [null, 0, 2, 4, 2, 0], 6: [null, 0, 2, 2, 2, 2], m6: [null, 0, 2, 2, 1, 2] };

export function posicionGuitarra(a) {
  const ab = ABIERTOS[`${a.raiz}:${a.tipo}`];
  if (ab) return { trastes: ab, cejilla: 0 };
  const opciones = [];
  for (const [forma, base] of [[FORMA_MI, 4], [FORMA_LA, 9]]) {
    const f = forma[a.tipo] || forma[a.tipo.startsWith("m") ? "m" : ""];
    if (!f) continue;
    let tr = (a.raiz - base + 12) % 12;
    if (tr === 0) tr = 12;
    opciones.push({ trastes: f.map((x) => (x === null ? -1 : x + tr)), cejilla: tr });
  }
  opciones.sort((x, y) => x.cejilla - y.cejilla);
  return opciones[0];
}

export function svgGuitarra(a) {
  const p = posicionGuitarra(a);
  if (!p) return "";
  const usados = p.trastes.filter((x) => x > 0);
  const max = Math.max(...usados, 1), min = Math.min(...usados, 99);
  const desde = max > 5 ? min : 1; // primer traste dibujado
  const W = 150, H = 170, x0 = 25, y0 = 34, dx = 20, dy = 26;
  let s = `<svg viewBox="0 0 ${W} ${H}" class="dg-guitarra" role="img" aria-label="Posición en guitarra">`;
  if (desde === 1) s += `<rect x="${x0}" y="${y0 - 4}" width="${dx * 5}" height="4" class="dg-cejuela"/>`;
  else s += `<text x="${x0 - 8}" y="${y0 + dy / 2 + 4}" text-anchor="end" class="dg-num">${desde}</text>`;
  for (let i = 0; i <= 5; i++) s += `<line x1="${x0}" y1="${y0 + i * dy}" x2="${x0 + dx * 5}" y2="${y0 + i * dy}" class="dg-linea"/>`;
  for (let c = 0; c < 6; c++) s += `<line x1="${x0 + c * dx}" y1="${y0}" x2="${x0 + c * dx}" y2="${y0 + dy * 5}" class="dg-linea"/>`;
  if (p.cejilla) {
    const ini = p.trastes.findIndex((x) => x === p.cejilla);
    const fin = 5 - [...p.trastes].reverse().findIndex((x) => x === p.cejilla);
    const y = y0 + (p.cejilla - desde + 0.5) * dy;
    s += `<rect x="${x0 + ini * dx - 8}" y="${y - 8}" width="${(fin - ini) * dx + 16}" height="16" rx="8" class="dg-punto"/>`;
  }
  p.trastes.forEach((t, c) => {
    const x = x0 + c * dx;
    if (t === -1) s += `<text x="${x}" y="${y0 - 10}" text-anchor="middle" class="dg-x">×</text>`;
    else if (t === 0) s += `<circle cx="${x}" cy="${y0 - 14}" r="5" class="dg-abierta"/>`;
    else if (t !== p.cejilla) s += `<circle cx="${x}" cy="${y0 + (t - desde + 0.5) * dy}" r="8" class="dg-punto"/>`;
  });
  return s + "</svg>";
}

export function svgPiano(a) {
  const notas = new Set((INTERVALOS[a.tipo] || INTERVALOS[""]).map((x) => a.raiz + x));
  const blancas = [0, 2, 4, 5, 7, 9, 11], negras = { 1: 0, 3: 1, 6: 3, 8: 4, 10: 5 };
  const W = 14 * 18, H = 90, marcas = [];
  let s = `<svg viewBox="0 0 ${W + 2} ${H + 2}" class="dg-piano" role="img" aria-label="Notas en el piano">`;
  const marca = (abs, x, y) => {
    if (notas.has(abs)) marcas.push(`<circle cx="${x}" cy="${y}" r="6" class="dg-on"/>`);
    else if (a.bajo !== null && abs === a.bajo) marcas.push(`<circle cx="${x}" cy="${y}" r="6" class="dg-bajo"/>`);
  };
  for (let o = 0; o < 2; o++) blancas.forEach((n, i) => {
    const x = (o * 7 + i) * 18 + 1;
    s += `<rect x="${x}" y="1" width="18" height="${H}" rx="3" class="dg-blanca"/>`;
    marca(o * 12 + n, x + 9, H - 12);
  });
  for (let o = 0; o < 2; o++) for (const [n, i] of Object.entries(negras)) {
    const x = (o * 7 + i) * 18 + 13;
    s += `<rect x="${x}" y="1" width="11" height="${H * 0.6}" rx="2" class="dg-negra"/>`;
    marca(o * 12 + +n, x + 5.5, H * 0.6 - 10);
  }
  return s + marcas.join("") + "</svg>";
}

export function notasDe(a) {
  return (INTERVALOS[a.tipo] || INTERVALOS[""]).map((i) => NOMBRES[(a.raiz + i) % 12]);
}
export const nombreNota = (n) => NOMBRES[n];
