// Avisos en el teléfono (Notification API). Funcionan mientras la app está abierta o en segundo plano.
// Avisos con la app totalmente cerrada necesitarían un servidor (Cloud Functions, plan Blaze de Firebase).
const CLAVE = "gda_avisos_on";
export const avisosDisponibles = () => "Notification" in window;
export const avisosActivos = () => avisosDisponibles() && Notification.permission === "granted" && localStorage.getItem(CLAVE) === "1";

export async function activarAvisos(on) {
  if (!avisosDisponibles()) return false;
  if (!on) { localStorage.setItem(CLAVE, "0"); return false; }
  const p = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
  localStorage.setItem(CLAVE, p === "granted" ? "1" : "0");
  return p === "granted";
}

export async function avisar(titulo, cuerpo, etiqueta) {
  if (!avisosActivos()) return;
  // No avisar si la persona está mirando la app en ese momento
  if (document.visibilityState === "visible" && document.hasFocus()) return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const opc = { body: cuerpo, tag: etiqueta, icon: "icon-192.png", badge: "icon-192.png", renotify: true };
    if (reg) await reg.showNotification(titulo, opc); else new Notification(titulo, opc);
  } catch {}
}

// Recuerda qué turnos ya se avisaron, para no repetir
export function turnosNuevos(eventos, uid) {
  let vistos;
  try { vistos = new Set(JSON.parse(localStorage.getItem("gda_turnos_vistos")) || []); } catch { vistos = new Set(); }
  const primera = !localStorage.getItem("gda_turnos_vistos");
  const mios = eventos.filter((e) => (e.asignados || []).some((a) => a.uid === uid));
  const nuevos = primera ? [] : mios.filter((e) => !vistos.has(e.id));
  try { localStorage.setItem("gda_turnos_vistos", JSON.stringify(mios.map((e) => e.id))); } catch {}
  return nuevos;
}
