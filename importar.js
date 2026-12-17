// Importar canciones desde un PDF o un TXT.
// Lee el texto con su posición y tamaño, reconstruye los espacios (para que los acordes
// sigan cayendo sobre la sílaba correcta) y separa las canciones por sus títulos.

import { esLineaAcordes } from "./acordes.js";

const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs";
const WORKER = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs";

const norm = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

let pdfjs = null;
async function cargarPdfJs(origen) {
  if (origen) return origen;
  if (!pdfjs) {
    pdfjs = await import(PDFJS);
    pdfjs.GlobalWorkerOptions.workerSrc = WORKER;
  }
  return pdfjs;
}

// Lee todas las líneas del PDF: [{texto, tam, negrita, pagina}]
export async function lineasDePdf(datos, lib) {
  const P = await cargarPdfJs(lib);
  const doc = await P.getDocument({ data: datos, isEvalSupported: false }).promise;
  const out = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const pag = await doc.getPage(p);
    const tc = await pag.getTextContent();
    const items = tc.items.filter((it) => it.str !== undefined && (it.str.trim() || it.width > 0));
    // Agrupar por renglón (misma altura)
    const filas = [];
    for (const it of items) {
      const y = it.transform[5], tam = Math.abs(it.transform[3]) || Math.abs(it.transform[0]) || it.height || 10;
      let f = filas.find((r) => Math.abs(r.y - y) < Math.max(2, tam * 0.35));
      if (!f) { f = { y, piezas: [] }; filas.push(f); }
      f.piezas.push({ x: it.transform[4], ancho: it.width, str: it.str, tam, fuente: tc.styles?.[it.fontName]?.fontFamily || it.fontName || "" , nombre: it.fontName || "" });
    }
    filas.sort((a, b) => b.y - a.y);
    const filasPag = [];
    for (const f of filas) {
      f.piezas.sort((a, b) => a.x - b.x);
      // Ancho promedio de un carácter (sin contar espacios), para convertir distancias en espacios
      let chars = 0, ancho = 0;
      for (const pz of f.piezas) { const t = pz.str.replace(/\s+$/, ""); if (t.trim()) { chars += t.length; ancho += pz.ancho * (t.length / pz.str.length); } }
      const cw = chars ? ancho / chars : 5;
      // Se mide el hueco real entre un pedazo y el anterior: si es casi cero, es la misma palabra
      let texto = "", fin = f.piezas[0].x;
      for (const pz of f.piezas) {
        if (!pz.str) continue;
        const hueco = pz.x - fin;
        if (!pz.str.trim()) { // pedazo que es solo espacio: vale lo que mide
          if (texto) texto += " ".repeat(Math.max(1, Math.round((pz.x + pz.ancho - fin) / cw)));
          fin = Math.max(fin, pz.x + pz.ancho);
          continue;
        }
        if (texto && hueco > cw * 0.45 && !/\s$/.test(texto) && !/^\s/.test(pz.str)) texto += " ".repeat(Math.max(1, Math.round(hueco / cw)));
        else if (texto && hueco > cw * 1.5) texto += " ".repeat(Math.round(hueco / cw) - (/\s$/.test(texto) ? 1 : 0));
        texto += pz.str;
        fin = Math.max(fin, pz.x + pz.ancho);
      }
      const x0 = f.piezas[0].x;
      const tam = Math.max(...f.piezas.map((pz) => pz.tam));
      const negrita = f.piezas.some((pz) => /bold|black|heavy|semibold/i.test(pz.nombre + " " + pz.fuente));
      filasPag.push({ texto: texto.replace(/\s+$/, ""), tam: Math.round(tam * 10) / 10, negrita, pagina: p, x: x0, y: f.y, cw });
    }
    // Alinear cada línea de acordes con la letra de abajo aunque empiecen en distinta posición
    for (let i = 0; i < filasPag.length - 1; i++) {
      const a = filasPag[i], l = filasPag[i + 1];
      if (!esLineaAcordes(a.texto) || esLineaAcordes(l.texto) || !l.texto.trim()) continue;
      const dif = Math.round((a.x - l.x) / a.cw);
      if (dif > 0) a.texto = " ".repeat(dif) + a.texto;
      else if (dif < 0) l.texto = " ".repeat(-dif) + l.texto;
    }
    out.push(...filasPag);
    out.push({ texto: "", tam: 0, pagina: p, salto: true });
  }
  return out;
}

export function lineasDeTexto(texto) {
  return String(texto).replace(/\r/g, "").split("\n").map((t) => ({ texto: t.replace(/\t/g, "    ").replace(/\s+$/, ""), tam: 0 }));
}

const RE_NUMERADO = /^\s*(\d{1,3})\s*[.)\-–]\s+(\S.*)$/;
const RE_PARTE = /^\s*(intro|estrofa|verso|pre[\s-]?coro|coro|estribillo|puente|solo|interludio|final|outro|tag|instrumental)\b/i;
const RE_RUIDO = /^(\s*(p[aá]gina\s*)?\d{1,3}(\s*(de|\/)\s*\d{1,3})?\s*)$/i;
const RE_CADENA = /^\s*(>>\s*)?cambio de ritmo\s*:/i;

function tituloBonito(t) {
  t = t.replace(/\s*\((C|C#|Db|D|D#|Eb|E|F|F#|Gb|G|G#|Ab|A|A#|Bb|B)m?\)\s*$/, "").trim();
  t = t.replace(/^=+\s*|\s*=+$/g, "").trim();
  if (t === t.toUpperCase() && /[A-ZÁÉÍÓÚÑ]/.test(t)) t = t.toLowerCase().replace(/^\p{L}/u, (c) => c.toUpperCase());
  return t;
}
const tonoDelTitulo = (t) => (/\(((?:C|C#|Db|D|D#|Eb|E|F|F#|Gb|G|G#|Ab|A|A#|Bb|B)m?)\)\s*$/.exec(t) || [])[1] || "";

// Separa las líneas en canciones. secciones: ["Júbilo", "Alabanzas", …]; esAcordes: función que detecta líneas de acordes
export function separarCanciones(lineas, { secciones = [], esAcordes = () => false, nombreArchivo = "", seccionPorDefecto = "" } = {}) {
  const claveSec = new Map(secciones.map((s) => [norm(s), s]));
  // En un TXT no hay posiciones: se recuerda qué renglones tenían una línea en blanco antes (separa estrofas)
  lineas.forEach((l, i) => { if (i && !lineas[i - 1].texto.trim() && !lineas[i - 1].salto) l.vacioAntes = true; });
  const conTexto = lineas.filter((l) => l.texto.trim());
  if (!conTexto.length) return [];

  // Tamaño de letra del cuerpo (el más frecuente)
  const cuenta = new Map();
  for (const l of conTexto) if (l.tam) cuenta.set(l.tam, (cuenta.get(l.tam) || 0) + l.texto.length);
  const cuerpo = [...cuenta.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 0;
  const maxTam = Math.max(...conTexto.map((l) => l.tam || 0));
  // El renglón más grande es el título del documento solo si aparece una vez y hay otros títulos más pequeños
  const vecesMax = conTexto.filter((l) => l.tam === maxTam).length;
  const hayOtrosTitulos = conTexto.some((l) => l.tam && l.tam < maxTam && l.tam >= cuerpo * 1.15);
  const hayNumerados = conTexto.filter((l) => RE_NUMERADO.test(l.texto) && !RE_PARTE.test(l.texto.replace(RE_NUMERADO, "$2"))).length >= 2;

  const esSeccion = (t) => {
    const k = norm(t.replace(/^[=\s]+|[=\s]+$/g, ""));
    return claveSec.get(k) || (k === "ofrenda" ? "Ofrenda" : null);
  };
  const esTitulo = (l, i) => {
    const t = l.texto.trim();
    if (t.length > 80 || esAcordes(t) || RE_PARTE.test(t) || /:\s*$/.test(t)) return false;
    if (hayNumerados) return RE_NUMERADO.test(t);
    // Sin números: un renglón claramente más grande que la letra
    if (cuerpo && l.tam >= cuerpo * 1.15) return true;
    return false;
  };

  const canciones = [];
  let actual = null, seccion = seccionPorDefecto, tituloDoc = null;
  conTexto.forEach((l, i) => {
    const t = l.texto.trim();
    if (RE_RUIDO.test(t) || RE_CADENA.test(t)) return;
    const sec = esSeccion(t);
    if (sec && t.length < 30) { seccion = sec; actual = null; return; }
    // Título del documento: el primer renglón más grande, antes de cualquier canción
    if (!canciones.length && !actual && maxTam && l.tam === maxTam && vecesMax === 1 && (hayOtrosTitulos || hayNumerados) && !RE_NUMERADO.test(t) && tituloDoc === null) { tituloDoc = t; return; }
    if (esTitulo(l, i)) {
      const crudo = (RE_NUMERADO.exec(t)?.[2] || t).trim();
      actual = { titulo: tituloBonito(crudo), tono: tonoDelTitulo(crudo), seccion, lineas: [] };
      canciones.push(actual);
      return;
    }
    if (!actual) {
      if (!hayNumerados && !(cuerpo && maxTam > cuerpo * 1.15)) {
        // Sin títulos detectables: todo el archivo es una canción
        actual = { titulo: tituloBonito(nombreArchivo.replace(/\.(pdf|txt)$/i, "").replace(/[-_]+/g, " ")) || "Canción", tono: "", seccion, lineas: [] };
        canciones.push(actual);
      } else return;
    }
    actual.lineas.push(l);
  });

  // Armar la letra conservando los renglones en blanco entre estrofas
  for (const c of canciones) {
    const ls = c.lineas;
    const sangria = Math.min(...ls.map((l) => l.texto.match(/^\s*/)[0].length));
    // Separación normal entre renglones (la más común) para detectar el espacio entre estrofas
    const saltos = [];
    for (let i = 1; i < ls.length; i++) if (ls[i].y !== undefined && ls[i].pagina === ls[i - 1].pagina) saltos.push(+(ls[i - 1].y - ls[i].y).toFixed(1));
    const frec = new Map(); saltos.forEach((d) => d > 0 && frec.set(d, (frec.get(d) || 0) + 1));
    const normal = [...frec.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] || 0;
    let txt = "";
    for (let i = 0; i < ls.length; i++) {
      const l = ls[i], prev = ls[i - 1];
      const linea = l.texto.slice(sangria);
      if (prev && normal && l.y !== undefined && prev.pagina === l.pagina && prev.y - l.y > normal * 1.45) txt += "\n";
      else if (prev && l.y === undefined && l.vacioAntes) txt += "\n";
      txt += (txt ? "\n" : "") + linea;
    }
    c.letra = txt.replace(/\n{3,}/g, "\n\n").trim();
    delete c.lineas;
  }
  return canciones.filter((c) => c.letra.length > 0);
}

// ---------------------------------------------------------------------------
// Corrección automática de lo que suele salir mal al sacar canciones de un PDF
// ---------------------------------------------------------------------------

// Palabras frecuentes en cantos cristianos: sirven para reconocer palabras partidas ("Aho ra" → "Ahora")
const nrm = (t) => String(t ?? "").toLowerCase().replace(/ñ/g, "\u0001").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\u0001/g, "ñ").replace(/[^a-zñ]/g, "");
const BASE = `ahora alabanza alabanzas alabare alabaremos alabarte alabar alabad aleluya alma amado amor amigo ante adorar adorare adoraremos adorarte adoracion alrededor autoridad bendito bendicion bendiciones bendecire belleza bueno cantare cantaremos cantar cantad cantico cielo cielos contigo conmigo corazon cordero cristo cruz cuando cuerpo danzar delante desde despues digno dios divino donde entonces enemigo entre espiritu esperanza estar estas eterno eternamente fidelidad fiel fuego fuerza fuerzas gloria glorioso gozo gracia gracias grande hasta hermoso hijo hosanna iglesia jamas jehova jesus jesucristo justicia levantare levantamos libertad libertara libre llamado majestad manos maravilloso mientras misericordia montaña mundo nacion naciones nadie nombre noche nunca nuestro nuestra omnipotente padre palabra pastor perdon poder poderoso porque presencia presente proclamare promesa pueblo quiero redentor reinara reino rey rodillas salvacion salvador salvo sangre santo santa santidad senor siempre siervo sobre soberano solamente tambien tierra toda todas todo todos trono unico verdad victoria victorioso vida viene voluntad adorandote alabandote cantando danzando gloriosa maravillosa misericordioso conocereis espiritu`.split(" ");
const BASE_SET = new Set([...BASE, "mañana", "loores", "dara", "daras", "alabado", "exaltado", "exaltare", "magnifico", "resucitado", "consolador", "creador", "hermosura", "rendido", "rendire", "postrado", "sublime", "inmenso", "infinito", "admirable", "renuevas", "restaurar", "derramar", "derrama", "habitar", "habitas", "anhelo", "deseo", "mejor", "contigo", "acercarme", "camino", "verdadero", "glorificar", "glorificate", "santidad"].map((w) => nrm(w)));
// Palabras cortas que sí existen solas: nunca se toman como pedazos
const CORTAS = new Set("a al ante con de del el en es esa ese eso esta este fue ha he la las le les lo los me mi mis ni no nos o os para por que se si sin su sus te ti tu tus un una uno y ya yo".split(" "));

// Encabezados y pies que se repiten en cada página (título del evento, número de página…)
export function quitarRepetidos(lineas) {
  const porPagina = new Map();
  for (const l of lineas) if (l.pagina && l.texto.trim()) { if (!porPagina.has(l.pagina)) porPagina.set(l.pagina, []); porPagina.get(l.pagina).push(l); }
  if (porPagina.size < 2) return { lineas, quitadas: 0 };
  const bordes = new Map();
  for (const ls of porPagina.values()) {
    const cand = new Set([...ls.slice(0, 2), ...ls.slice(-2)].map((l) => norm(l.texto).replace(/\d+/g, "#")));
    for (const k of cand) bordes.set(k, (bordes.get(k) || 0) + 1);
  }
  const min = Math.max(2, Math.ceil(porPagina.size * 0.6));
  const repetidas = new Set([...bordes].filter(([k, n]) => n >= min && k.length < 80).map(([k]) => k));
  let quitadas = 0;
  const out = lineas.filter((l) => {
    if (!l.pagina || !l.texto.trim()) return true;
    const ls = porPagina.get(l.pagina), i = ls.indexOf(l);
    const enBorde = i < 2 || i >= ls.length - 2;
    if (enBorde && repetidas.has(norm(l.texto).replace(/\d+/g, "#")) && !esLineaAcordes(l.texto)) { quitadas++; return false; }
    return true;
  });
  return { lineas: out, quitadas };
}

// Vocabulario: palabras de todo el documento y del repertorio, más la lista base
export function vocabulario(textos) {
  const v = new Map();
  for (const t of textos) for (const linea of String(t || "").split("\n")) {
    if (esLineaAcordes(linea)) continue;
    for (const w of linea.split(/\s+/)) { const k = nrm(w); if (k.length > 1) v.set(k, (v.get(k) || 0) + 1); }
  }
  return v;
}

// Quita un espacio en la línea de acordes encima para que los acordes sigan sobre su sílaba
function quitarEspacioAcordes(linea, col) {
  for (let j = col; j < linea.length; j++) if (linea[j] === " " && (j === 0 || linea[j - 1] === " " || j === col)) return linea.slice(0, j) + linea.slice(j + 1);
  return linea;
}

// Une palabras partidas en una línea de letra; devuelve la línea y las palabras unidas
function unirPartidas(linea, vocab, arriba) {
  const unidas = [];
  let l = linea, ac = arriba;
  // 1) Letras sueltas: "A h o r a" → "Ahora"
  l = l.replace(/(?<![\p{L}])(\p{L})((?: \p{L}){2,})(?![\p{L}])/gu, (m, a, resto, pos) => {
    const w = (a + resto).replace(/ /g, "");
    if (BASE_SET.has(nrm(w)) || vocab.has(nrm(w)) || w.length >= 4) {
      unidas.push(w);
      if (ac !== null) for (let k = 0; k < resto.length / 2; k++) ac = quitarEspacioAcordes(ac, pos + 1);
      return w;
    }
    return m;
  });
  // 2) Palabra partida en tres o cuatro pedazos cortos: "A le lu ya" → "Aleluya", "pre sen cia" → "presencia"
  let otra = true, vueltas = 0;
  while (otra && vueltas++ < 20) {
    otra = false;
    const pals = [...l.matchAll(/\p{L}+/gu)].map((m) => ({ t: m[0], i: m.index }));
    buscar: for (const n of [4, 3]) {
      for (let a = 0; a + n <= pals.length; a++) {
        const tramo = pals.slice(a, a + n);
        // pedazos seguidos, separados por un solo espacio, y cortos
        if (tramo.some((x, q) => x.t.length > 4 || (q && x.i !== tramo[q - 1].i + tramo[q - 1].t.length + 1))) continue;
        const w = tramo.map((x) => x.t).join(""), k = nrm(w);
        if (k.length < 5 || !(BASE_SET.has(k) || (vocab.get(k) || 0) >= 2)) continue;
        if (tramo.every((x) => CORTAS.has(nrm(x.t)) || BASE_SET.has(nrm(x.t)))) continue;
        const ini = tramo[0].i, fin = tramo[n - 1].i + tramo[n - 1].t.length;
        l = l.slice(0, ini) + w + l.slice(fin);
        if (ac !== null) for (let q = 0; q < n - 1; q++) ac = quitarEspacioAcordes(ac, ini + 1);
        unidas.push(w);
        otra = true;
        break buscar;
      }
    }
  }
  // 3) Palabra partida en dos: "Aho ra", "espi ritu"
  let cambio = true, guard = 0;
  while (cambio && guard++ < 20) {
    cambio = false;
    const re = /(\p{L}+) (\p{L}+)/gu;
    let m;
    while ((m = re.exec(l))) {
      const [todo, a, b] = m;
      const ka = nrm(a), kb = nrm(b), kj = nrm(a + b);
      const real = (k) => BASE_SET.has(k) || CORTAS.has(k);
      const cj = vocab.get(kj) || 0;
      let unir = false;
      if (kj.length >= 4 && !(real(ka) && real(kb))) {
        if (BASE_SET.has(kj)) unir = true; // palabra conocida partida
        else if (cj >= 2 && (vocab.get(ka) || 0) < cj && (vocab.get(kb) || 0) < cj && !real(ka) && !real(kb)) unir = true; // aparece entera en el mismo PDF más veces que sus pedazos
      }
      if (unir) {
        const pos = m.index + a.length;
        l = l.slice(0, pos) + l.slice(pos + 1);
        if (ac !== null) ac = quitarEspacioAcordes(ac, pos);
        unidas.push(a + b);
        cambio = true;
        break;
      }
      re.lastIndex = m.index + a.length + 1;
    }
  }
  return { linea: l, arriba: ac, unidas };
}

const RAIZ_TONO = /^(Do|Re|Mi|Fa|Sol|La|Si|[A-G])([#b]?)(m(?!aj))?/;
const LAT = { Do: "C", Re: "D", Mi: "E", Fa: "F", Sol: "G", La: "A", Si: "B" };
function tonoDeLetra(letra, tonos) {
  for (const linea of String(letra).split("\n")) {
    if (!esLineaAcordes(linea)) continue;
    const tok = linea.trim().split(/\s+/).find((t) => RAIZ_TONO.test(t.replace(/^[(/]+/, "")));
    if (!tok) continue;
    const m = RAIZ_TONO.exec(tok.replace(/^[(/]+/, ""));
    const t = (LAT[m[1]] || m[1]) + (m[2] || "") + (m[3] ? "m" : "");
    if (tonos.includes(t)) return t;
    const eq = { "A#": "Bb", "D#": "Eb", "G#": "Ab", "Gb": "F#", "Db": "C#", "Cb": "B", "A#m": "Bbm", "Abm": "G#m", "Dbm": "C#m", "Gbm": "F#m" }[t];
    if (eq && tonos.includes(eq)) return eq;
  }
  return "";
}

// Corrige una canción ya separada. Devuelve la canción con letra corregida y la lista de correcciones
export function corregirCancion(c, vocab, tonos) {
  const correcciones = [];
  const ls = String(c.letra).split("\n");
  const todas = [];
  for (let i = 0; i < ls.length; i++) {
    const linea = ls[i];
    if (!linea.trim() || esLineaAcordes(linea)) continue;
    const prev = i > 0 && esLineaAcordes(ls[i - 1]) ? ls[i - 1] : null;
    const r = unirPartidas(linea, vocab, prev);
    if (r.unidas.length) { ls[i] = r.linea; if (prev !== null) ls[i - 1] = r.arriba; todas.push(...r.unidas); }
  }
  let letra = ls.map((x) => x.replace(/\s+$/, "")).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  if (todas.length) correcciones.push(`${todas.length} ${todas.length === 1 ? "palabra unida" : "palabras unidas"}: ${[...new Set(todas)].slice(0, 6).join(", ")}${todas.length > 6 ? "…" : ""}`);
  let tono = c.tono || "";
  if (!tono) { tono = tonoDeLetra(letra, tonos); if (tono) correcciones.push(`Tono detectado: ${tono}`); }
  // Título: sin comillas, números ni espacios dobles
  const titulo = String(c.titulo || "").replace(/^["“'«]+|["”'»]+$/g, "").replace(/\s{2,}/g, " ").trim();
  if (titulo !== c.titulo) correcciones.push("Título limpiado");
  return { ...c, titulo, tono, letra, correcciones };
}

// ---------------------------------------------------------------------------
// Separar un texto que trae varias canciones juntas
// ---------------------------------------------------------------------------
const esParte = (t) => RE_PARTE.test(t) || /:\s*$/.test(t) || /^\[.*\]$/.test(t);
const pareceTitulo = (t) => { t = t.trim(); return !!t && t.length <= 60 && !esLineaAcordes(t) && !esParte(t) && !RE_RUIDO.test(t); };

// Renglones donde parece empezar otra canción (índices del texto dividido por "\n")
export function sugerirCortes(letra) {
  const ls = String(letra).split("\n");
  const sig = (i) => { for (let j = i + 1; j < ls.length; j++) if (ls[j].trim()) return j; return -1; };
  const primera = ls.findIndex((l) => l.trim());
  const cortes = [];
  for (let i = primera + 1; i < ls.length; i++) {
    const t = ls[i].trim();
    if (!pareceTitulo(t)) continue;
    let vacias = 0; for (let j = i - 1; j >= 0 && !ls[j].trim(); j--) vacias++;
    const anterior = ls.slice(0, i).reverse().find((l) => l.trim()) || "";
    const separador = /^\s*([=\-_*~·•]{3,})\s*$/.test(anterior);
    if (!vacias && !separador) continue;
    const j = sig(i), siguiente = j >= 0 ? ls[j].trim() : "";
    let puntos = 0;
    if (RE_NUMERADO.test(t) && !RE_PARTE.test(t.replace(RE_NUMERADO, "$2"))) puntos += 3;
    if (tonoDelTitulo(t)) puntos += 3;
    if (separador) puntos += 3;
    if (vacias >= 2) puntos += 2;
    if (siguiente && esParte(siguiente)) puntos += 2;
    // Renglón de letra sin acordes encima, pero con acordes debajo: es un título
    if (siguiente && esLineaAcordes(siguiente) && !esLineaAcordes(ls[i - 1] || "")) puntos += 3;
    if (t === t.toUpperCase() && /[A-ZÁÉÍÓÚÑ]/.test(t) && t.split(/\s+/).length >= 2) puntos += 1;
    if (puntos >= 3) cortes.push(i);
  }
  return cortes;
}

// Corta el texto en los renglones indicados. El primer renglón de cada pedazo, si parece título, se usa como título.
export function trocearCancion(letra, cortes, tonos = []) {
  const ls = String(letra).split("\n");
  const inicios = [0, ...[...new Set(cortes)].filter((i) => i > 0 && i < ls.length).sort((a, b) => a - b)];
  return inicios.map((ini, n) => {
    let trozo = ls.slice(ini, inicios[n + 1] ?? ls.length);
    while (trozo.length && (!trozo[0].trim() || /^\s*[=\-_*~·•]{3,}\s*$/.test(trozo[0]))) trozo.shift();
    while (trozo.length && (!trozo[trozo.length - 1].trim() || /^\s*[=\-_*~·•]{3,}\s*$/.test(trozo[trozo.length - 1]))) trozo.pop();
    let titulo = "", tono = "";
    if (trozo.length > 1 && pareceTitulo(trozo[0]) && (n > 0 || esLineaAcordes(trozo[1]) || esParte(trozo[1]) || RE_NUMERADO.test(trozo[0].trim()) || tonoDelTitulo(trozo[0]))) {
      const crudo = (RE_NUMERADO.exec(trozo[0].trim())?.[2] || trozo[0]).trim();
      titulo = tituloBonito(crudo); tono = tonoDelTitulo(crudo);
      trozo = trozo.slice(1);
      while (trozo.length && !trozo[0].trim()) trozo.shift();
    }
    const texto = trozo.join("\n").replace(/\n{3,}/g, "\n\n");
    if (!tono) tono = tonoDeLetra(texto, tonos);
    return { inicio: ini, titulo, tono, letra: texto };
  }).filter((p) => p.letra.trim());
}

// ---------------------------------------------------------------------------
// Texto pegado de una página de acordes (LaCuerda, Cifra Club, Ultimate Guitar…)
// ---------------------------------------------------------------------------
const RUIDO_WEB = /^(compartir|imprimir|tono\s*:|capo|afinaci[oó]n|transportar|transponer|acordes?\b|tablatura|suscr[ií]bete|publicidad|anuncio|descargar|ver (el )?video|https?:\/\/|www\.|copyright|©|letra (y acordes )?de\b|lyrics?\b|\d[\d.,]*\s*(visitas|vistas|views)|reportar|correo|whatsapp|facebook|twitter|instagram|cifra club|lacuerda|ultimate guitar|simplificar|auto ?scroll|desplazamiento|tama[nñ]o|exibir|imprimir|composici[oó]n|composer|colabora|enviado por|corregir|favoritos?|añadir a|agregar a|iniciar sesi[oó]n|cerrar|men[uú]|inicio)\b/i;
const PARTES_PT = [[/^\[?\s*primeira parte\s*\]?$/i, "[Verso 1]"], [/^\[?\s*segunda parte\s*\]?$/i, "[Verso 2]"], [/^\[?\s*terceira parte\s*\]?$/i, "[Verso 3]"],
  [/^\[?\s*refr[aã]o\s*\]?$/i, "[Coro]"], [/^\[?\s*pr[eé][\s-]?refr[aã]o\s*\]?$/i, "[Pre-coro]"], [/^\[?\s*ponte\s*\]?$/i, "[Puente]"], [/^\[?\s*(chorus)\s*\]?$/i, "[Coro]"],
  [/^\[?\s*(verse)\s*(\d*)\s*\]?$/i, (m) => `[Verso ${m[2] || 1}]`], [/^\[?\s*(bridge)\s*\]?$/i, "[Puente]"], [/^\[?\s*(pre[\s-]?chorus)\s*\]?$/i, "[Pre-coro]"]];
export function limpiarPegado(texto, tonos = []) {
  let ls = String(texto || "").replace(/\r/g, "").replace(/ /g, " ").replace(/\t/g, "    ").split("\n").map((l) => l.replace(/\s+$/, ""));
  let tono = "";
  const fuera = [];
  ls = ls.filter((l) => {
    const t = l.trim();
    const mt = /^tono\s*:\s*([A-G][#b]?m?|(?:Do|Re|Mi|Fa|Sol|La|Si)[#b]?m?)\b/i.exec(t);
    if (mt) { tono = mt[1]; fuera.push(t); return false; }
    if (/^[eBGDAEbgdae]\s*\|[-\d|hpbr/\\~x ]+\|?\s*$/.test(t)) { fuera.push(t); return false; } // tablaturas
    if (t && !esLineaAcordes(t) && RUIDO_WEB.test(t) && t.length < 70) { fuera.push(t); return false; }
    return true;
  }).map((l) => { const t = l.trim(); for (const [re, nuevo] of PARTES_PT) { const m = re.exec(t); if (m) return typeof nuevo === "function" ? nuevo(m) : nuevo; } return l; })
    // "[Intro] G D7 G" → la parte en su renglón y los acordes abajo
    .flatMap((l) => { const m = /^\s*(\[[^\]]{2,24}\])\s+(.+)$/.exec(l); return m && esLineaAcordes(m[2]) ? [m[1].replace(/\[\s*(\w)/, (x, c) => "[" + c.toUpperCase()), m[2]] : [l]; });
  while (ls.length && !ls[0].trim()) ls.shift();
  // Título: primer renglón si parece título; si el segundo es corto y sin acordes, es el artista
  let titulo = "", artista = "";
  if (ls.length > 2 && pareceTitulo(ls[0]) && !esParte(ls[0].trim())) {
    titulo = tituloBonito(ls[0].replace(/\s*[-–|]\s*(letra|acordes|chords|cifra).*$/i, "")); ls.shift();
    if (ls[0] && pareceTitulo(ls[0]) && ls[0].trim().split(/\s+/).length <= 5 && !ls[0].trim().endsWith(",") && (ls[1] === undefined || !ls[1].trim() || esLineaAcordes(ls[1]) || esParte(ls[1].trim()))) { artista = ls[0].trim(); ls.shift(); }
  }
  const letra = ls.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!tono) tono = tonoDeLetra(letra, tonos);
  return { titulo, artista, tono, letra, quitadas: fuera.length };
}
// Título de un video: quita "(Video Oficial)", "| Letra", "En vivo"…
export function tituloDeVideo(t) {
  return String(t || "")
    .replace(/[([]\s*(video|v[ií]deo|lyric|letra|audio|official|oficial|en vivo|live|ac[uú]stico|4k|hd|remaster)[^)\]]*[)\]]/gi, "")
    .replace(/\s*[|│]\s*.*$/, "")
    .replace(/\s*[-–]\s*(video oficial|letra|lyrics?|en vivo|live|official video)\b.*$/i, "")
    .replace(/\s{2,}/g, " ").trim();
}
