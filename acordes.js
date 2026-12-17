// Acordes: detectar, transponer y dibujar letras con acordes.
// Formatos aceptados en la letra:
//   1) Acordes sobre la letra (una línea solo de acordes y debajo la letra)
//   2) Acordes en línea estilo ChordPro: "Cris[G]to vi[D]ve"
// Notación americana (C D E…) o latina (Do Re Mi…).

const SOST = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const BEM = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const LAT_S = ["Do", "Do#", "Re", "Re#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"];
const LAT_B = ["Do", "Reb", "Re", "Mib", "Mi", "Fa", "Solb", "Sol", "Lab", "La", "Sib", "Si"];
const BASE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11, DO: 0, RE: 2, MI: 4, FA: 5, SOL: 7, LA: 9, SI: 11 };
export const TONOS = ["C", "C#", "Db", "D", "Eb", "E", "F", "F#", "Gb", "G", "Ab", "A", "Bb", "B",
  "Cm", "C#m", "Dm", "D#m", "Ebm", "Em", "Fm", "F#m", "Gm", "G#m", "Am", "Bbm", "Bm"];

const RAIZ = "(Do|Re|Mi|Fa|Sol|La|Si|[A-G])";
const ALT = "(#|b|♯|♭)?";
const SUF = "((?:maj|min|dim|aug|sus|add|m|M|º|°|ø|\\+|-|\\d|\\(|\\)|#|b|♯|♭)*)";
const RE_ACORDE = new RegExp(`^${RAIZ}${ALT}${SUF}(?:\\/${RAIZ}${ALT})?$`);
const SEPARADORES = /^(\||\|\||-|–|—|\/|x\d+|\(x\d+\)|\/x\d+\/|\.{1,3}|%|:\|\||\|\|:|n\.?c\.?)$/i;
const PARTES_RE = "intro|estrofa|verso|pre[\\s-]?coro|coro|estribillo|puente|solo|interludio|intermedio|instrumental|final|outro|tag";
const RE_SECCION = new RegExp(`^\\s*(${PARTES_RE})\\s*\\d*\\s*:?\\s*(.*)$`, "i");
// "[Coro]", "[Verso 2]" o una línea que solo dice "Verso", "coro 2", "Pre-Coro"
const RE_SEC_CORCHETES = new RegExp(`^\\s*\\[\\s*((?:${PARTES_RE})[^\\]]{0,20})\\]\\s*$`, "i");
const RE_SEC_SOLA = new RegExp(`^\\s*((?:${PARTES_RE})(?:\\s*\\d+)?)\\s*$`, "i");
export function esCabecera(l) {
  return RE_SEC_CORCHETES.test(l) || RE_SEC_SOLA.test(l) || (RE_SECCION.test(l) && /:/.test(l) && String(l).split(":")[0].trim().split(/\s+/).length <= 3);
}

const idx = (raiz, alt) => {
  let n = BASE[raiz.toUpperCase()];
  if (n === undefined) return null;
  if (alt === "#" || alt === "♯") n++;
  if (alt === "b" || alt === "♭") n--;
  return (n + 12) % 12;
};

export function esAcorde(tok) {
  const m = RE_ACORDE.exec(tok);
  if (!m) return false;
  // "Mi", "La", "Si", "Sol" solos como palabras: aceptarlos solo si la palabra va en mayúscula inicial (ya exigido)
  return true;
}

// Acordes unidos con guion en una sola pieza: "F-G-Am" (cada parte debe ser un acorde)
const SEP_COMP = /([-–])/;
const esCompuesto = (n) => /[-–]/.test(n) && !/^[-–]|[-–]$/.test(n) && n.split(/[-–]/).every((p) => p && esAcorde(p));

// Una línea es "de acordes" si todas sus piezas son acordes o separadores y hay al menos un acorde.
const nucleo = (t) => /^([(/]*)(.*?)([)/,]*)$/.exec(t);
export function esLineaAcordes(linea) {
  const toks = String(linea).trim().split(/\s+/).filter(Boolean);
  if (!toks.length) return false;
  let hay = 0;
  for (const t of toks) {
    if (SEPARADORES.test(t)) continue;
    const n = nucleo(t)[2];
    if (!n || SEPARADORES.test(n)) continue;
    if (!esAcorde(n) && !esCompuesto(n)) return false;
    hay++;
  }
  // Una sola palabra latina que también es palabra común ("Mi", "Si", "La") no basta en una línea con texto alrededor
  if (hay === 1 && toks.length === 1 && /^(Mi|Si|La)$/.test(toks[0])) return false;
  return hay > 0;
}

const esLatina = (raiz) => raiz.length > 1;
export function preferirBemoles(tono) {
  const m = /^(Do|Re|Mi|Fa|Sol|La|Si|[A-G])(#|b|♯|♭)?(m(?!aj))?/.exec(String(tono || "").trim());
  if (!m) return false;
  if (m[2] === "b" || m[2] === "♭") return true;
  if (m[2] === "#" || m[2] === "♯") return false;
  const n = idx(m[1], m[2]);
  return m[3] ? [2, 7, 0, 5].includes(n) : n === 5;
}

function nombreNota(n, latina, bemol) {
  return (latina ? (bemol ? LAT_B : LAT_S) : (bemol ? BEM : SOST))[(n % 12 + 12) % 12];
}

// notacion: "auto" (respeta la escrita) | "americana" | "latina"
export function transponerAcorde(acorde, semis, { bemol = false, notacion = "auto" } = {}) {
  const m = RE_ACORDE.exec(acorde);
  if (!m) return acorde;
  const [, r, a, suf, rb, ab] = m;
  const lat = notacion === "auto" ? esLatina(r) : notacion === "latina";
  const n = idx(r, a);
  let out = nombreNota(n + semis, lat, bemol) + suf;
  if (rb) out += "/" + nombreNota(idx(rb, ab) + semis, lat, bemol);
  return out;
}

// Transpone una línea de acordes conservando las columnas (para que sigan cayendo en la sílaba correcta).
export function transponerLinea(linea, semis, opc) {
  let out = "";
  const re = /\S+/g;
  let m;
  while ((m = re.exec(linea))) {
    const t = m[0];
    const [, a, n, z] = nucleo(t);
    const nuevo = SEPARADORES.test(t) || !n ? t
      : esAcorde(n) ? a + transponerAcorde(n, semis, opc) + z
      : esCompuesto(n) ? a + n.split(SEP_COMP).map((p) => (SEP_COMP.test(p) ? p : transponerAcorde(p, semis, opc))).join("") + z
      : t;
    const pos = Math.max(m.index, out.length + (out.length ? 1 : 0));
    out = out.padEnd(pos, " ") + nuevo;
  }
  return out;
}

// Distancia en semitonos entre dos tonos ("G" → "A" = 2)
export function semitonos(de, a) {
  const p = (t) => { const m = /^(Do|Re|Mi|Fa|Sol|La|Si|[A-G])(#|b)?/.exec(String(t || "").trim()); return m ? idx(m[1], m[2]) : null; };
  const x = p(de), y = p(a);
  if (x === null || y === null) return 0;
  return (y - x + 12) % 12;
}
export function tonoTranspuesto(tono, semis, notacion = "auto") {
  if (!tono) return "";
  const menor = /m$/.test(tono) && !/maj$/.test(tono);
  const raiz = tono.replace(/m$/, "");
  const m = /^(Do|Re|Mi|Fa|Sol|La|Si|[A-G])(#|b)?/.exec(raiz);
  const n = m ? (idx(m[1], m[2]) + semis + 12) % 12 : 0;
  const bemol = semis === 0 ? preferirBemoles(tono) : (menor ? [0, 2, 3, 5, 7, 10].includes(n) : [1, 3, 5, 8, 10].includes(n));
  return transponerAcorde(raiz, semis, { bemol, notacion }) + (menor ? "m" : "");
}

// ChordPro en línea → [línea de acordes, línea de letra]
function partirChordPro(linea) {
  let letra = "", acordes = "";
  const re = /\[([^\]]+)\]/g;
  let ultimo = 0, m;
  while ((m = re.exec(linea))) {
    letra += linea.slice(ultimo, m.index);
    const pos = Math.max(letra.length, acordes.length + (acordes.length ? 1 : 0));
    acordes = acordes.padEnd(pos, " ") + m[1];
    ultimo = re.lastIndex;
  }
  letra += linea.slice(ultimo);
  return [acordes, letra];
}

// Analiza la letra en una lista de líneas tipificadas:
//   {t:"sec", texto} encabezado de sección · {t:"ac", texto} acordes · {t:"le", texto} letra · {t:"vac"}
export function analizar(texto) {
  const out = [];
  for (const raw of String(texto || "").replace(/\r/g, "").split("\n")) {
    const linea = raw.replace(/\t/g, "    ").replace(/\s+$/, "");
    if (!linea.trim()) { out.push({ t: "vac" }); continue; }
    const cc = RE_SEC_CORCHETES.exec(linea) || RE_SEC_SOLA.exec(linea);
    if (cc) { out.push({ t: "sec", texto: cc[1].trim() }); continue; }
    if (/\[[^\]]+\]/.test(linea) && /\[(Do|Re|Mi|Fa|Sol|La|Si|[A-G])/.test(linea)) {
      const [ac, le] = partirChordPro(linea);
      if (ac.trim()) out.push({ t: "ac", texto: ac });
      if (le.trim()) out.push({ t: "le", texto: le });
      continue;
    }
    if (esLineaAcordes(linea)) { out.push({ t: "ac", texto: linea }); continue; }
    const s = RE_SECCION.exec(linea);
    if (s && /:\s*/.test(linea) && linea.split(":")[0].trim().split(/\s+/).length <= 3) {
      const cab = linea.split(":")[0].trim();
      const resto = linea.slice(linea.indexOf(":") + 1).trim();
      if (resto && esLineaAcordes(resto)) { out.push({ t: "sec", texto: cab }); out.push({ t: "ac", texto: resto }); }
      else out.push({ t: "sec", texto: resto ? `${cab}  ${resto}` : cab });
      continue;
    }
    out.push({ t: "le", texto: linea });
  }
  return out;
}

export function tieneAcordes(texto) {
  return analizar(texto).some((l) => l.t === "ac");
}

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// HTML de la hoja. opc: {acordes:true, semis:0, tono:"", notacion:"auto"}
// Tipo, sigla y color de cada parte (como en Setlio: In, V1, C1, Pu…)
const TIPOS = [
  [/^intro/, "intro", "In", "#b57be6"],
  [/^(instrumental|interludio|intermedio)/, "inst", "IN", "#9d86e9"],
  [/^(estrofa|verso)/, "verso", "V", "#5aa9ff"],
  [/^pre[\s-]?coro/, "precoro", "PC", "#38c3b0"],
  [/^(coro|estribillo)/, "coro", "C", "#f0645a"],
  [/^puente/, "puente", "Pu", "#f08a24"],
  [/^solo/, "solo", "So", "#e46aa8"],
  [/^(final|outro)/, "final", "F", "#5cc98a"],
  [/^tag/, "tag", "T", "#e2b93b"]
];
export function infoPartes(textos) {
  const cuenta = {};
  return textos.map((t) => {
    const n = String(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
    const def = TIPOS.find(([re]) => re.test(n));
    const tipo = def ? def[1] : "otra";
    cuenta[tipo] = (cuenta[tipo] || 0) + 1;
    const num = (/^\D*?(\d+)/.exec(n.split(/\s{2,}|\//)[0]) || [])[1];
    let abrev = def ? def[2] : String(t).trim().slice(0, 2);
    if (tipo === "verso" || tipo === "coro") abrev += num || cuenta[tipo];
    return { tipo, abrev, color: def ? def[3] : "#9aa3c7" };
  });
}
const conAcordes = (t) => esc(t).replace(/\S+/g, (m) => {
  const n = m.replace(/^[(/]+|[)/,]+$/g, "");
  if (!esAcorde(n) && esCompuesto(n)) return m.split(SEP_COMP).map((p) => (SEP_COMP.test(p) ? p : `<b class="ac">${p}</b>`)).join("");
  return `<b class="ac">${m}</b>`;
});

// HTML de la hoja: cada parte en su tarjeta. opc: {acordes:true, semis:0, tono:"", notacion:"auto"}
export function hojaHTML(texto, opc = {}) {
  const { acordes = true, semis = 0, tono = "", notacion = "auto" } = opc;
  const bemol = preferirBemoles(tonoTranspuesto(tono, semis, notacion));
  const lineas = analizar(texto);
  const info = infoPartes(lineas.filter((l) => l.t === "sec").map((l) => l.texto));
  let html = `<section class="h-bloque sin-cab" data-parte="-1">`, nSec = 0;
  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i];
    if (l.t === "vac") { html += `<div class="h-vac"></div>`; continue; }
    if (l.t === "sec") {
      const inf = info[nSec];
      const [nom, ...resto] = l.texto.split(/\s{2,}|(?=\/)/);
      html += `</section><section class="h-bloque" data-parte="${nSec}" data-tipo="${inf.tipo}" style="--pc:${inf.color}">
        <header class="h-sec"><span class="h-ab">${esc(inf.abrev)}</span><span class="h-nom">${esc(nom)}</span>${resto.length ? `<span class="h-extra">${esc(resto.join(" "))}</span>` : ""}</header>`;
      nSec++;
      continue;
    }
    if (l.t === "ac") {
      if (!acordes) continue;
      const t = semis || notacion !== "auto" ? transponerLinea(l.texto, semis, { bemol, notacion }) : l.texto;
      const sig = lineas[i + 1];
      if (sig && sig.t === "le") {
        html += `<div class="h-par"><div class="h-ac">${conAcordes(t)}</div><div class="h-le">${esc(sig.texto) || "&nbsp;"}</div></div>`;
        i++;
      } else html += `<div class="h-ac h-solo">${conAcordes(t)}</div>`;
      continue;
    }
    html += `<div class="h-le">${esc(acordes ? l.texto : l.texto.trim())}</div>`;
  }
  html += `</section>`;
  return html
    .replace(/(<div class="h-vac"><\/div>)+(<\/section>)/g, "$2")
    .replace(/(<header class="h-sec">[\s\S]*?<\/header>)(<div class="h-vac"><\/div>)+/g, "$1")
    .replace(/(<div class="h-vac"><\/div>){2,}/g, `<div class="h-vac"></div>`)
    .replace(/<section class="h-bloque sin-cab" data-parte="-1">(<div class="h-vac"><\/div>)*<\/section>/, "");
}

// Texto plano (para copiar, TXT, PDF y el modo en vivo)
export function textoPlano(texto, opc = {}) {
  const { acordes = true, semis = 0, tono = "", notacion = "auto" } = opc;
  const bemol = preferirBemoles(tonoTranspuesto(tono, semis, notacion));
  const out = [];
  for (const l of analizar(texto)) {
    if (l.t === "vac") out.push("");
    else if (l.t === "sec") out.push(l.texto.replace(/^(\S+(?:\s+\d+)?)/, (x) => x.toUpperCase() + ":"));
    else if (l.t === "ac") { if (acordes) out.push(semis || notacion !== "auto" ? transponerLinea(l.texto, semis, { bemol, notacion }) : l.texto); }
    else out.push(acordes ? l.texto : l.texto.trim());
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

// Partes de una canción en el orden escrito: [{nombre:"Coro /x2/", clave:"coro", texto:"letra sin acordes"}]
export function partesDe(texto) {
  const out = [];
  let cur = null;
  for (const l of analizar(texto)) {
    if (l.t === "sec") {
      const t = l.texto.replace(/\s+/g, " ").trim();
      const nombre = t.replace(/^(\S+)/, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
      cur = { nombre, clave: claveParte(t), lineas: [] };
      out.push(cur);
    } else if (cur) {
      if (l.t === "le") cur.lineas.push(l.texto.trim());
      if (l.t === "vac") cur.lineas.push("");
    }
  }
  const info = infoPartes(out.map((p) => p.nombre));
  return out.map((p, i) => ({ nombre: p.nombre, clave: p.clave, ...info[i], texto: p.lineas.join("\n").replace(/\n{3,}/g, "\n\n").trim() }));
}
export function claveParte(t) {
  let k = String(t || "").split(/\s{2,}|\/|:/)[0].toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\s-]/g, "");
  if (k === "estribillo") k = "coro";
  return k.replace(/^verso/, "estrofa");
}

// Pasa "acordes sobre la letra" al formato en línea: "Cris[G]to vive"
export function aInline(texto) {
  const ls = String(texto || "").replace(/\r/g, "").split("\n");
  const out = [];
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i].replace(/\t/g, "    ").replace(/\s+$/, "");
    const sig = ls[i + 1];
    const esSec = RE_SECCION.test(l) && /:/.test(l) && !esLineaAcordes(l);
    if (!esSec && esLineaAcordes(l) && sig !== undefined && sig.trim() && !esLineaAcordes(sig) && !/\[[^\]]+\]/.test(sig) && !(RE_SECCION.test(sig) && /:/.test(sig))) {
      let letra = sig.replace(/\t/g, "    ").replace(/\s+$/, "");
      const toks = [];
      const re = /\S+/g; let m;
      while ((m = re.exec(l))) toks.push([m.index, m[0]]);
      for (const [col, ac] of toks.reverse()) {
        if (col > letra.length) letra = letra.padEnd(col, " ");
        letra = letra.slice(0, col) + `[${ac}]` + letra.slice(col);
      }
      out.push(letra.replace(/\s+$/, ""));
      i++;
    } else out.push(l);
  }
  return out.join("\n");
}

// Acordes más usados en un tono (para elegir rápido en el editor)
export function acordesDelTono(tono, notacion = "auto") {
  const t = String(tono || "C").trim() || "C";
  const menor = /m$/.test(t) && !/maj$/.test(t);
  const base = menor ? ["Am", "C", "Dm", "Em", "F", "G", "E7", "E", "G7"] : ["C", "Dm", "Em", "F", "G", "Am", "G7", "C7", "D7", "Dm7", "Am7", "F/C", "C/E", "G/B"];
  const semis = menor ? semitonos("A", t.replace(/m$/, "")) : semitonos("C", t);
  const bemol = preferirBemoles(t);
  return base.map((a) => transponerAcorde(a, semis, { bemol, notacion }));
}

// Al revés que aInline: "Cris[G]to vive" → línea de acordes encima de la letra
export function aEncima(texto) {
  const out = [];
  for (const raw of String(texto || "").replace(/\r/g, "").split("\n")) {
    const linea = raw.replace(/\s+$/, "");
    const esSec = RE_SEC_CORCHETES.test(linea) || RE_SEC_SOLA.test(linea);
    if (!esSec && /\[[^\]]+\]/.test(linea) && /\[(Do|Re|Mi|Fa|Sol|La|Si|[A-G])/.test(linea)) {
      const [ac, le] = partirChordPro(linea);
      if (ac.trim()) out.push(ac.replace(/\s+$/, ""));
      if (le.trim()) out.push(le.replace(/\s+$/, ""));
      continue;
    }
    out.push(linea);
  }
  return out.join("\n");
}

// Semitonos para ir de un tono a otro (por el camino más corto, -5..+6). null si alguno no se entiende.
const LAT_A_EN = { DO: "C", RE: "D", MI: "E", FA: "F", SOL: "G", LA: "A", SI: "B" };
function raizDe(tono) {
  const m = /^(Do|Re|Mi|Fa|Sol|La|Si|[A-G])(#|b|♯|♭)?/i.exec(String(tono || "").trim());
  if (!m) return null;
  const r = LAT_A_EN[m[1].toUpperCase()] || m[1].toUpperCase();
  return idx(r, m[2]);
}
export function semisEntre(desde, hasta) {
  const a = raizDe(desde), b = raizDe(hasta);
  if (a === null || b === null) return null;
  return ((b - a + 18) % 12) - 6 || 0;
}
// Número de la nota raíz de un tono (C=0 … B=11), con semitonos de transporte
export const notaDeTono = (tono, semis = 0) => { const r = raizDe(tono); return r === null ? null : (((r + semis) % 12) + 12) % 12; };
