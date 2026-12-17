// Pad de fondo (colchón): un sonido suave y sostenido en el tono de la canción, para transiciones y oración.
// Se genera con Web Audio, sin archivos: raíz, quinta y octava con osciladores un poco desafinados, filtro y reverberación.
export const pad = { on: false, nota: null, vol: 0.6 };
let ctx = null, salida = null, reverb = null, voz = null;

function iniciar() {
  if (ctx) return;
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  salida = ctx.createGain(); salida.gain.value = pad.vol * 0.35;
  // Reverberación: respuesta de ruido que se apaga en ~4 s
  reverb = ctx.createConvolver();
  const largo = ctx.sampleRate * 4, ir = ctx.createBuffer(2, largo, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < largo; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / largo, 2.6); }
  reverb.buffer = ir;
  const seco = ctx.createGain(); seco.gain.value = 0.55;
  const mojado = ctx.createGain(); mojado.gain.value = 0.75;
  pad._entrada = ctx.createGain();
  pad._entrada.connect(seco).connect(salida);
  pad._entrada.connect(reverb).connect(mojado).connect(salida);
  salida.connect(ctx.destination);
}

function crearVoz(nota) {
  const t = ctx.currentTime;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1, t + 3.5);
  const filtro = ctx.createBiquadFilter(); filtro.type = "lowpass"; filtro.frequency.value = 900; filtro.Q.value = 0.6;
  // El filtro "respira" despacio
  const lfo = ctx.createOscillator(), lfoG = ctx.createGain(); lfo.frequency.value = 0.07; lfoG.gain.value = 350;
  lfo.connect(lfoG).connect(filtro.frequency); lfo.start();
  filtro.connect(g).connect(pad._entrada);
  // Raíz en la 2.ª octava (C2 = 65.4 Hz) para que suene grave y cálido
  const raiz = 65.406 * Math.pow(2, nota / 12) * (nota > 6 ? 1 : 2);
  const capas = [[1, 0.5, "sawtooth"], [1.5, 0.28, "sawtooth"], [2, 0.32, "triangle"], [3, 0.12, "triangle"], [4, 0.08, "sine"]];
  const oscs = [lfo];
  for (const [mult, vol, tipo] of capas) for (const des of [-7, 6]) {
    const o = ctx.createOscillator(), og = ctx.createGain();
    o.type = tipo; o.frequency.value = raiz * mult; o.detune.value = des + (Math.random() * 4 - 2);
    og.gain.value = vol / 2; o.connect(og).connect(filtro); o.start(); oscs.push(o);
  }
  return { g, oscs };
}
function soltarVoz(v, seg = 3) {
  if (!v) return;
  const t = ctx.currentTime;
  v.g.gain.cancelScheduledValues(t); v.g.gain.setValueAtTime(Math.max(v.g.gain.value, 0.0001), t); v.g.gain.exponentialRampToValueAtTime(0.0001, t + seg);
  v.oscs.forEach((o) => { try { o.stop(t + seg + 0.1); } catch {} });
}

// Empieza o cambia de tono con un cruce suave
export function tocarPad(nota) {
  if (nota === null || nota === undefined) return;
  iniciar(); ctx.resume?.();
  if (pad.on && pad.nota === nota) return;
  soltarVoz(voz, 2.5);
  voz = crearVoz(nota); pad.on = true; pad.nota = nota;
}
export function pararPad() { if (!ctx) return; soltarVoz(voz, 3); voz = null; pad.on = false; pad.nota = null; }
export function volumenPad(v) { pad.vol = v; if (salida) salida.gain.setTargetAtTime(v * 0.35, ctx.currentTime, 0.2); }
