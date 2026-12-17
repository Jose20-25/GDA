// Metrónomo con el BPM de la canción (clic más fuerte en el primer tiempo)
export const metronomo = { on: false, t: null, ctx: null, n: 0, alPulso: null };
function clic(fuerte) {
  const c = metronomo.ctx; if (!c) return;
  const o = c.createOscillator(), g = c.createGain();
  o.frequency.value = fuerte ? 1500 : 1000;
  g.gain.setValueAtTime(0.0001, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.5, c.currentTime + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.06);
  o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + 0.07);
  metronomo.alPulso?.(fuerte);
}
export function arrancarMetronomo(bpm) {
  clearInterval(metronomo.t);
  if (!bpm) return;
  metronomo.ctx ||= new (window.AudioContext || window.webkitAudioContext)();
  metronomo.n = 0;
  metronomo.t = setInterval(() => clic(metronomo.n++ % 4 === 0), 60000 / bpm);
}
export function detenerMetronomo() { metronomo.on = false; clearInterval(metronomo.t); }
