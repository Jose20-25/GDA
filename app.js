import { initializeApp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js";
import {
  getAuth, initializeAuth, inMemoryPersistence, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithRedirect,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut, updateProfile,
  EmailAuthProvider, reauthenticateWithCredential, updatePassword
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";
import {
  initializeFirestore, getFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, addDoc, deleteDoc, doc, getDoc, setDoc, updateDoc, onSnapshot, serverTimestamp, writeBatch,
  query, where, arrayUnion, arrayRemove, getDocs, deleteField
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { SECCIONES, INSTRUMENTOS, $, esc, norm, leer, guardar, slug, iniciales, colorDe, hoyISO, MESES, DIAS, fechaDe, fechaLarga, hora12, bajar } from "./util.js";
import { crearPdf, crearCancionero } from "./pdf.js";
import { metronomo, arrancarMetronomo, detenerMetronomo } from "./metronomo.js";
import { pad, tocarPad, pararPad, volumenPad } from "./pad.js";
import { firebaseConfig } from "./firebase-config.js";
const ICONOS = {"cerrar": "<path d=\"M6 6l12 12M18 6L6 18\"/>", "izq": "<path d=\"M15 5l-7 7 7 7\"/>", "der": "<path d=\"M9 5l7 7-7 7\"/>", "mas": "<path d=\"M12 5v14M5 12h14\"/>", "ajustes": "<path d=\"M4 7h9M17 7h3M4 17h3M11 17h9\"/><circle cx=\"15\" cy=\"7\" r=\"2\"/><circle cx=\"9\" cy=\"17\" r=\"2\"/>", "metro": "<path d=\"M9 3h6l3.5 18h-13z\"/><path d=\"M12 17l4.5-9\"/><path d=\"M8 13h8\"/>", "completa": "<path d=\"M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5\"/>", "puntos": "<circle cx=\"5\" cy=\"12\" r=\"1.6\"/><circle cx=\"12\" cy=\"12\" r=\"1.6\"/><circle cx=\"19\" cy=\"12\" r=\"1.6\"/>", "auriculares": "<path d=\"M4 15v-3a8 8 0 0116 0v3\"/><rect x=\"3\" y=\"14\" width=\"4\" height=\"6\" rx=\"1.5\"/><rect x=\"17\" y=\"14\" width=\"4\" height=\"6\" rx=\"1.5\"/>", "vivo": "<circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M7.5 7.5a6.4 6.4 0 000 9M16.5 7.5a6.4 6.4 0 010 9M4.6 4.6a10.5 10.5 0 000 14.8M19.4 4.6a10.5 10.5 0 010 14.8\"/>", "check": "<path d=\"M5 12.5l4.5 4.5L19 7.5\"/>"};
const ico = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONOS[n]}</svg>`;
import { avisosDisponibles, avisosActivos, activarAvisos, avisar, turnosNuevos } from "./notificaciones.js";
import { armarRespaldo, leerRespaldo } from "./respaldo.js";
import { leerAcorde, svgGuitarra, svgPiano, notasDe, nombreNota } from "./diagramas.js";
import { aInline, aEncima, acordesDelTono, esAcorde, infoPartes, esCabecera } from "./acordes.js";
import { TONOS, hojaHTML, textoPlano, tonoTranspuesto, semisEntre, notaDeTono, analizar, tieneAcordes, esLineaAcordes, partesDe, claveParte } from "./acordes.js";

// La página (index.html) y este código deben ser de la misma versión. Si el teléfono mezcló una página
// guardada vieja con el código nuevo, se borra lo guardado y se recarga una vez, para no trabar la app.
const VERSION_APP = "v31";
{
  const vPag = document.querySelector('meta[name="gda-version"]')?.content;
  if (vPag !== VERSION_APP && sessionStorage.getItem("gda_recargo") !== VERSION_APP) {
    sessionStorage.setItem("gda_recargo", VERSION_APP);
    const limpiar = "caches" in window ? caches.keys().then((ks) => Promise.all(ks.map((k) => caches.delete(k)))) : Promise.resolve();
    limpiar.catch(() => {}).finally(() => location.reload());
    throw new Error("Versión mezclada: recargando");
  }
}

// ---------- Firebase ----------
const app = initializeApp(firebaseConfig);
let db;
try { db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }); }
catch { db = getFirestore(app); }
const auth = getAuth(app);
// Segunda conexión solo para que el administrador cree cuentas sin que se cierre su propia sesión
let authAltas = null;
const conexionAltas = () => (authAltas ||= initializeAuth(initializeApp(firebaseConfig, "altas"), { persistence: inMemoryPersistence }));
// "ana.lopez" → "ana.lopez@gda-alabanzas.app"; un correo real se deja igual
const DOMINIO_USUARIOS = "gda-alabanzas.app";
const aCorreo = (t) => { const v = String(t || "").trim().toLowerCase(); return v.includes("@") ? v : v.replace(/[^a-z0-9._-]/g, "") + "@" + DOMINIO_USUARIOS; };
const usuarioDe = (email) => String(email || "").endsWith("@" + DOMINIO_USUARIOS) ? email.split("@")[0].split("+")[0] : email;
const esUsuarioSimple = (email) => String(email || "").endsWith("@" + DOMINIO_USUARIOS);
// Si el administrador le dio una contraseña nueva, el mismo usuario apunta a otra cuenta (accesos/{usuario})
async function correoDeEntrada(t) {
  const v = String(t || "").trim().toLowerCase();
  if (v.includes("@")) return v;
  const base = v.replace(/[^a-z0-9._-]/g, "");
  if (base) try { const s = await getDoc(doc(db, "accesos", base)); if (s.exists() && s.data().email) return s.data().email; } catch {}
  return aCorreo(v);
}

function aviso(msg, accion) {
  const a = $("aviso");
  a.textContent = msg;
  a.classList.toggle("con-accion", !!accion);
  if (accion) {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = accion.texto;
    b.onclick = () => { a.classList.remove("ver"); accion.fn(); };
    a.append(" ", b);
  }
  a.classList.add("ver");
  clearTimeout(aviso.t);
  aviso.t = setTimeout(() => a.classList.remove("ver"), accion ? 6000 : 2600);
}
const fallo = (e, msg) => { console.error(e); registrarError(e, msg || "guardar"); aviso(msg || "No se pudo guardar. Revisa tu conexión."); };

// ---------- Registro de errores: lo que falla en el teléfono de alguien le llega al administrador ----------
const erroresEnviados = new Set();
function registrarError(e, donde = "") {
  try {
    if (!db || !user) return;
    const msg = String(e?.message || e?.reason?.message || e || "Error").slice(0, 500);
    const clave = donde + "|" + msg;
    if (erroresEnviados.has(clave) || erroresEnviados.size >= 8) return;
    if (/offline|network|unavailable|Failed to fetch|Load failed/i.test(msg)) return;
    erroresEnviados.add(clave);
    addDoc(collection(db, "errores"), {
      msg, donde: String(donde).slice(0, 120), pila: String(e?.stack || "").slice(0, 1500),
      uid: user.uid, nombre: perfil?.nombre || "", aparato: navigator.userAgent.slice(0, 200),
      version: VERSION_APP, fecha: new Date().toISOString(), creado: serverTimestamp()
    }).catch(() => {});
  } catch {}
}
window.addEventListener("error", (ev) => registrarError(ev.error || ev.message, "pantalla"));
window.addEventListener("unhandledrejection", (ev) => registrarError(ev.reason, "proceso"));

// Cerrar cualquier diálogo con [data-cerrar]
document.addEventListener("click", (e) => { const b = e.target.closest("[data-cerrar]"); if (b) b.closest("dialog")?.close(); });

// ---------- Estado ----------
let user = null, perfil = null, ministerio = null;
let canciones = [], cadenas = [], eventos = [], miembros = [];
let subs = [], subPerfil = null;
let vista = "inicio";
let notacion = leer("gda_notacion", "auto");
const ROLES = { director: "Administrador", musico: "Músico", miembro: "Músico", corista: "Corista", multimedia: "Multimedia", pendiente: "Sin acceso" };
const esDirector = () => perfil?.rol === "director";
const activo = () => ["director", "musico", "miembro", "corista", "multimedia"].includes(perfil?.rol);
const veAcordes = () => perfil?.rol !== "corista" && perfil?.rol !== "multimedia";
const porId = (id) => canciones.find((c) => c.id === id);
const cadenaPorId = (id) => cadenas.find((c) => c.id === id);
const miembroPorId = (id) => miembros.find((m) => m.id === id);

// ---------- Entrada / acceso ----------
function pantalla(cual) {
  ["entCargando", "entLogin", "entSetup", "entPendiente"].forEach((id) => ($(id).hidden = id !== cual));
  document.body.classList.toggle("cargando", !!cual);
}

$("btnGoogle").onclick = async () => {
  const prov = new GoogleAuthProvider();
  prov.setCustomParameters({ prompt: "select_account" });
  try { await signInWithPopup(auth, prov); }
  catch (e) {
    if (e?.code === "auth/popup-blocked" || e?.code === "auth/operation-not-supported-in-this-environment") return signInWithRedirect(auth, prov);
    if (e?.code === "auth/popup-closed-by-user" || e?.code === "auth/cancelled-popup-request") return;
    fallo(e, e?.code === "auth/unauthorized-domain" ? "Este dominio no está autorizado en Firebase (mira el LEEME)." : "No se pudo entrar con Google.");
  }
};
const MSG_AUTH = {
  "auth/invalid-credential": "Usuario o contraseña incorrectos.", "auth/wrong-password": "Contraseña incorrecta.",
  "auth/user-not-found": "No existe ese usuario.", "auth/email-already-in-use": "Ese usuario o correo ya existe. Usa otro.",
  "auth/too-many-requests": "Demasiados intentos. Espera unos minutos.",
  "auth/weak-password": "La contraseña debe tener al menos 6 caracteres.", "auth/invalid-email": "El correo no es válido.",
  "auth/operation-not-allowed": "El acceso con correo no está activado en Firebase (mira el LEEME)."
};
$("formCorreo").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  try { await signInWithEmailAndPassword(auth, await correoDeEntrada(f.email.value), f.clave.value); }
  catch (err) { console.error(err); aviso(MSG_AUTH[err?.code] || "No se pudo entrar."); }
});
$("btnOlvide").onclick = async () => {
  const em = $("formCorreo").email.value.trim();
  if (!em) return aviso("Escribe tu correo primero");
  if (!em.includes("@")) return aviso("Pídele al administrador una contraseña nueva");
  try { await sendPasswordResetEmail(auth, em); aviso("Te enviamos un correo para cambiar la contraseña"); }
  catch (err) { aviso(MSG_AUTH[err?.code] || "No se pudo enviar el correo."); }
};
$("btnSalirPend").onclick = () => signOut(auth);

$("formSetup").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  try {
    const b = writeBatch(db);
    b.set(doc(db, "config", "ministerio"), { nombre: f.ministerio.value.trim(), dueno: user.uid, creado: serverTimestamp() });
    b.set(doc(db, "usuarios", user.uid), {
      nombre: f.nombre.value.trim(), email: user.email || "", foto: user.photoURL || "",
      rol: "director", instrumentos: [], creado: serverTimestamp()
    });
    await b.commit();
    location.reload();
  } catch (err) { fallo(err, "No se pudo crear. ¿Publicaste las reglas de Firestore? (mira el LEEME)"); }
});

function pintarMinisterio() {
  const n = ministerio?.nombre || "Generación de Adoradores";
  $("hdrMinisterio").textContent = n;
  $("entMinisterio").textContent = n;
  aplicarMarca(ministerio?.color, ministerio?.logo);
}
// Color principal y logo del ministerio (se guardan en la configuración y los ve todo el equipo)
function aplicarMarca(color, logo) {
  const st = document.documentElement.style;
  if (color && /^#[0-9a-f]{6}$/i.test(color)) { st.setProperty("--marca", color); guardar("gda_marca", color); }
  else { st.removeProperty("--marca"); }
  $("hdrLogo").hidden = !logo; if (logo) $("hdrLogo").src = logo;
  $("entLogo").src = logo || "icon-192.png";
  try { logo ? localStorage.setItem("gda_logo", logo) : localStorage.removeItem("gda_logo"); } catch {}
}
(() => { const c = leer("gda_marca", null); let l = null; try { l = localStorage.getItem("gda_logo"); } catch {} if (c || l) aplicarMarca(c, l); })();
let logoNuevo;
$("btnLogo").onclick = () => $("archivoLogo").click();
$("btnQuitarLogo").onclick = () => { logoNuevo = ""; $("vistaLogo").hidden = true; };
$("archivoLogo").addEventListener("change", (e) => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  const img = new Image();
  img.onload = () => {
    const k = Math.min(1, 256 / Math.max(img.width, img.height));
    const cv = document.createElement("canvas"); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
    cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
    logoNuevo = cv.toDataURL("image/png");
    $("vistaLogo").src = logoNuevo; $("vistaLogo").hidden = false;
    URL.revokeObjectURL(img.src);
  };
  img.src = URL.createObjectURL(f);
});

onAuthStateChanged(auth, async (u) => {
  user = u;
  pararDatos();
  subPerfil?.(); subPerfil = null;
  perfil = null;
  if (!u) { pantalla("entLogin"); return; }
  pantalla("entCargando");
  try {
    const cfg = await getDoc(doc(db, "config", "ministerio"));
    if (!cfg.exists()) {
      $("formSetup").nombre.value = u.displayName || "";
      return pantalla("entSetup");
    }
    ministerio = cfg.data();
    pintarMinisterio();
  } catch (e) {
    console.error(e);
    $("entCargando").innerHTML = `<p class="claro">No se pudo leer la configuración. Revisa tu internet o que las reglas de Firestore estén publicadas.</p>`;
    return;
  }
  subPerfil = onSnapshot(doc(db, "usuarios", u.uid), async (s) => {
    if (!s.exists()) {
      try {
        await setDoc(doc(db, "usuarios", u.uid), {
          nombre: u.displayName || (u.email || "").split("@")[0], email: u.email || "", foto: u.photoURL || "",
          rol: "pendiente", instrumentos: [], creado: serverTimestamp()
        });
      } catch (e) { fallo(e, "No se pudo registrar tu cuenta."); }
      return;
    }
    const antes = activo();
    if (s.data().rol === "reemplazado") {
      pararDatos(); perfil = null;
      await signOut(auth);
      aviso("Tu contraseña cambió. Entra con la nueva que te dio el administrador.");
      return;
    }
    perfil = { id: s.id, ...s.data() };
    if (!activo()) {
      pararDatos();
      $("pendNombre").textContent = perfil.nombre || "Hola";
      pintarInstrSel($("pendInstr"), perfil.instrumentos || [], async (lista) => {
        try { await updateDoc(doc(db, "usuarios", user.uid), { instrumentos: lista }); } catch (e) { fallo(e); }
      });
      return pantalla("entPendiente");
    }
    pantalla(null);
    document.body.classList.toggle("es-dir", esDirector());
    document.body.classList.toggle("corista", !veAcordes());
    pintarAvatar();
    estiloDesdePerfil();
    // Si cambia el rol entre corista y músico, se vuelve a cargar para pedir (o dejar de pedir) los acordes
    const recargar = !antes || veAcordesAntes !== veAcordes();
    veAcordesAntes = veAcordes();
    if (recargar) iniciarDatos();
    else pintarTodo();
    if (!antes && !leer(`gda_guia_${perfil.rol}`, 0) && !MODO_OBS) setTimeout(mostrarGuia, 900);
  }, (e) => fallo(e, "No se pudo leer tu perfil."));
});

// Avatar: foto si la hay, si no las iniciales sobre un color
const fotoDe = (m) => m?.foto || "";
function avHTML(m, cls = "av", extra = "") {
  const f = fotoDe(m);
  return `<span class="${cls}" style="background:${colorDe(m?.nombre || "")}">${f ? `<img src="${esc(f)}" alt="" referrerpolicy="no-referrer">` : esc(iniciales(m?.nombre))}${extra}</span>`;
}
// Cumpleaños: "MM-DD" guardado en el perfil
function proximosCumples(dias = 30) {
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const out = [];
  for (const m of miembros) {
    if (!m.cumple || m.rol === "pendiente" || !/^\d\d-\d\d$/.test(m.cumple)) continue;
    const [mm, dd] = m.cumple.split("-").map(Number);
    let f = new Date(hoy.getFullYear(), mm - 1, dd);
    if (f < hoy) f = new Date(hoy.getFullYear() + 1, mm - 1, dd);
    const falta = Math.round((f - hoy) / 864e5);
    if (falta <= dias) out.push({ m, falta, iso: `${f.getFullYear()}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}` });
  }
  return out.sort((a, b) => a.falta - b.falta);
}
const cumplesDe = (iso) => miembros.filter((m) => m.cumple && m.rol !== "pendiente" && m.cumple === iso.slice(5));
function pintarAvatar() {
  const b = $("btnPerfil");
  b.style.background = colorDe(perfil.nombre);
  b.innerHTML = perfil.foto ? `<img src="${esc(perfil.foto)}" alt="" referrerpolicy="no-referrer">` : esc(iniciales(perfil.nombre));
}

// Canciones guardadas con acordes entre corchetes ("lo[G]s santos"): el administrador las pasa una vez al formato normal
let corchetesRevisado = false;
async function arreglarCorchetes() {
  if (corchetesRevisado || !esDirector() || !cargado.has("canciones") || !cargado.has("acordes")) return;
  corchetesRevisado = true;
  const malas = cancionesBase.filter((c) => { const l = letrasConAcordes.get(c.id); return l && aEncima(l) !== l; });
  if (!malas.length) return;
  try {
    for (let i = 0; i < malas.length; i += 150) {
      const b = writeBatch(db);
      for (const c of malas.slice(i, i + 150)) escribirCancion(b, doc(db, "canciones", c.id), { letra: aEncima(letrasConAcordes.get(c.id)) });
      await b.commit();
    }
    console.info(`GDA: ${malas.length} canciones pasadas al formato de acordes encima de la letra`);
  } catch (e) { console.warn("No se pudieron arreglar las canciones con corchetes", e); corchetesRevisado = false; }
}

// ---------- Aviso de conexión ----------
function pintarConexion(volvio) {
  const el = $("conexion");
  // En el En vivo ya hay su propio aviso abajo (#sinRed)
  if (!navigator.onLine) { el.textContent = "Sin internet. Lo que cambies se guardará cuando vuelva la señal."; el.className = "conexion off"; el.hidden = !!sala; return; }
  if (volvio) { el.textContent = "Conectado de nuevo. Todo guardado."; el.className = "conexion ok"; el.hidden = false; clearTimeout(pintarConexion.t); pintarConexion.t = setTimeout(() => (el.hidden = true), 2500); }
  else el.hidden = true;
}
addEventListener("offline", () => pintarConexion());
addEventListener("online", () => pintarConexion(true));
pintarConexion();

// ---------- Datos recientes y antiguos ----------
const DIAS_EVENTOS = 120, DIAS_HISTORIAL = 400;
const haceDias = (n) => { const d = new Date(Date.now() - n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const limiteEventos = () => haceDias(DIAS_EVENTOS), limiteHistorial = () => haceDias(DIAS_HISTORIAL);
let eventosRecientes = [], historialReciente = [], antiguos = { cargados: false, eventos: [], historial: [] };
function unirEventos() {
  const ids = new Set(eventosRecientes.map((e) => e.id));
  eventos = [...antiguos.eventos.filter((e) => !ids.has(e.id)), ...eventosRecientes].sort((a, b) => (a.fecha + (a.hora || "")).localeCompare(b.fecha + (b.hora || "")));
}
function unirHistorial() {
  const ids = new Set(historialReciente.map((h) => h.id));
  historial = [...antiguos.historial.filter((h) => !ids.has(h.id)), ...historialReciente];
}
let cargandoAntiguos = null;
function cargarAntiguos() {
  if (antiguos.cargados) return Promise.resolve();
  return (cargandoAntiguos ??= Promise.all([
    getDocs(query(collection(db, "eventos"), where("fecha", "<", limiteEventos()))),
    getDocs(query(collection(db, "historial"), where("fecha", "<", limiteHistorial())))
  ]).then(([e, h]) => {
    antiguos = { cargados: true, eventos: e.docs.map((d) => ({ id: d.id, ...d.data() })), historial: h.docs.map((d) => ({ id: d.id, ...d.data() })) };
    unirEventos(); unirHistorial(); pintarTodo();
  }).catch((err) => { aviso("No se pudieron cargar los eventos anteriores. Revisa tu conexión."); throw err; }).finally(() => { cargandoAntiguos = null; }));
}

function pararDatos() { subs.forEach((u) => u()); subs = []; }
function iniciarDatos() {
  pararDatos();
  cargado.clear();
  const col = (nombre, fn, q = collection(db, nombre)) => subs.push(onSnapshot(q, (snap) => { cargado.add(nombre); fn(snap.docs.map((d) => ({ id: d.id, ...d.data() }))); pintarTodo(); },
    (e) => { console.error(e); aviso("No se pudo leer " + nombre + ". Revisa tu conexión."); }));
  letrasConAcordes = new Map();
  // Las canciones guardan solo la letra; los acordes van aparte y solo los leen músicos y administradores
  col("canciones", (l) => { cancionesBase = l; mezclarAcordes(); arreglarCorchetes(); });
  if (veAcordes()) col("acordes", (l) => { letrasConAcordes = new Map(l.map((x) => [x.id, x.letra])); mezclarAcordes(); arreglarCorchetes(); });
  col("cadenas", (l) => { cadenas = l.sort((a, b) => (b.actualizado?.seconds || 9e9) - (a.actualizado?.seconds || 9e9)); migrarCadenas(); });
  // Para no gastar el límite gratis: solo se escuchan los eventos recientes y el historial del último año.
  // Lo más viejo se pide una sola vez cuando alguien abre "Pasados" o los reportes (cargarAntiguos).
  antiguos = { cargados: false, eventos: [], historial: [] };
  col("eventos", (l) => {
    eventosRecientes = l;
    unirEventos();
    if (cargado.has("usuarios")) avisarCambios();
    for (const ev of turnosNuevos(eventos.filter((e) => e.fecha >= hoyISO()), user.uid)) {
      const mio = ev.asignados.find((a) => a.uid === user.uid);
      avisar("Tienes un turno nuevo", `${ev.titulo}, ${fechaLarga(ev.fecha)}${ev.hora ? " " + hora12(ev.hora) : ""}: ${mio?.rol || "servir"}`, "turno-" + ev.id);
    }
    revisarRecordatorios();
  }, query(collection(db, "eventos"), where("fecha", ">=", limiteEventos())));

// Recordatorio una hora antes de un culto o ensayo en el que estás asignado (mientras la app esté abierta)
const RECORDADOS = "gda_recordados";
function revisarRecordatorios() {
  if (!user || !perfil) return;
  let hechos;
  try { hechos = new Set(JSON.parse(localStorage.getItem(RECORDADOS)) || []); } catch { hechos = new Set(); }
  const ahora = Date.now();
  for (const ev of eventos) {
    if (!ev.hora || !ev.asignados?.some((a) => a.uid === user.uid)) continue;
    const falta = new Date(`${ev.fecha}T${ev.hora}:00`).getTime() - ahora;
    const clave = `${ev.id}-${ev.fecha}-${ev.hora}`;
    if (falta > 0 && falta <= 60 * 60 * 1000 && !hechos.has(clave)) {
      avisar("Culto o ensayo en una hora", `${ev.titulo}, ${hora12(ev.hora)}${ev.lugar ? " · " + ev.lugar : ""}`, "recordar-" + ev.id);
      hechos.add(clave);
    }
  }
  try { localStorage.setItem(RECORDADOS, JSON.stringify([...hechos].slice(-200))); } catch {}
}
setInterval(revisarRecordatorios, 5 * 60 * 1000);

  if (esDirector()) col("peticiones", (l) => { pedidas = l.sort((a, b) => (b.creado?.seconds || 0) - (a.creado?.seconds || 0)); pintarPedidas(); });
  col("historial", (l) => { historialReciente = l; unirHistorial(); }, query(collection(db, "historial"), where("fecha", ">=", limiteHistorial())));
  col("usuarios", (l) => (miembros = l.filter((m) => m.rol !== "reemplazado").sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"))));
  subs.push(onSnapshot(doc(db, "config", "ministerio"), (d) => { if (d.exists()) { ministerio = { ...ministerio, ...d.data() }; pintarRapidos(); } }, () => {}));
  subs.push(onSnapshot(doc(db, "notas", user.uid), (d) => { misNotas = (d.exists() && d.data().notas) || {}; if ($("dlgHoja").open) pintarHoja(); if (!$("esc").hidden) pintarEscena(); }, () => {}));
  pintarTodo();
  escucharEnvivo();
  subs.push(() => { subEnvivo?.(); subEnvivo = null; });
  if (sala && sala.codigo !== SALA_ID) { sala = null; guardar("gda_sala", null); } // salas antiguas con código
  if (sala) abrirSala();
  setTimeout(revisarCompartido, 400);
}

let veAcordesAntes = null;
let misNotas = {};
const notaHTML = (id) => misNotas[id] ? `<p class="mi-nota"><span>Mi nota</span>${esc(misNotas[id])}</p>` : "";
let historial = [];
// Cuántas veces y cuándo fue la última vez que se tocó cada canción en vivo
function estadisticas() {
  const m = new Map();
  for (const h of historial) for (const id of h.canciones || []) {
    const e = m.get(id) || { veces: 0, ultima: "" };
    e.veces++; if (h.fecha > e.ultima) e.ultima = h.fecha;
    m.set(id, e);
  }
  return m;
}
const diasDesde = (iso) => Math.round((fechaDe(hoyISO()) - fechaDe(iso)) / 864e5);
const haceTxt = (iso) => { const d = diasDesde(iso); return d <= 0 ? "hoy" : d === 1 ? "ayer" : d < 30 ? `hace ${d} días` : d < 60 ? "hace un mes" : `hace ${Math.round(d / 30)} meses`; };
let cancionesBase = [], letrasConAcordes = new Map(), migrando = false;
function mezclarAcordes() {
  canciones = cancionesBase.map((c) => (letrasConAcordes.has(c.id) ? { ...c, letra: letrasConAcordes.get(c.id) } : c))
    .sort((a, b) => a.titulo.localeCompare(b.titulo, "es"));
  if (esDirector()) migrarAcordes();
}
// Pasa los acordes de las canciones antiguas a la colección protegida (una sola vez)
async function migrarAcordes() {
  if (migrando) return;
  const pendientes = cancionesBase.filter((c) => !c.sinAcordes);
  if (!pendientes.length) return;
  migrando = true;
  try {
    for (let i = 0; i < pendientes.length; i += 200) {
      const b = writeBatch(db);
      for (const c of pendientes.slice(i, i + 200)) {
        b.set(doc(db, "acordes", c.id), { letra: c.letra || "" });
        b.update(doc(db, "canciones", c.id), { letra: soloLetra(c.letra), sinAcordes: true });
      }
      await b.commit();
    }
  } catch (e) { console.error(e); }
  migrando = false;
}
const soloLetra = (t) => textoPlano(t || "", { acordes: false });
// Letras editadas solo para una cadena: la versión con acordes va a "acordes/cad_<cadena>_<clave>"
const claveBloque = (cadId, k) => `cad_${cadId}_${k}`;
const letraBloque = (b, cadId) => (b.k && letrasConAcordes.has(claveBloque(cadId, b.k)) ? letrasConAcordes.get(claveBloque(cadId, b.k)) : b.letra);
// Prepara los bloques para guardar: la letra con acordes se escribe aparte y en la cadena queda solo la letra
function protegerBloques(lote, cadId, blq) {
  return blq.map((b) => {
    if (b.t !== "c" || b.letra === undefined) return b;
    if (!b.k) b.k = Math.random().toString(36).slice(2, 9);
    lote.set(doc(db, "acordes", claveBloque(cadId, b.k)), { letra: b.letra });
    return { ...b, letra: soloLetra(b.letra) };
  });
}
async function guardarCadena(cadId, datos, nueva = false) {
  const lote = writeBatch(db);
  const blq = protegerBloques(lote, cadId, datos.bloques || []);
  const cuerpo = { ...datos, bloques: blq, actualizado: serverTimestamp() };
  if (nueva) lote.set(doc(db, "cadenas", cadId), cuerpo); else lote.update(doc(db, "cadenas", cadId), cuerpo);
  await lote.commit();
}
// Pasa a la colección protegida las letras editadas de cadenas antiguas (una vez, lo hace un administrador)
let migrandoCad = false;
async function migrarCadenas() {
  if (migrandoCad || !esDirector()) return;
  const pend = cadenas.filter((k) => (k.bloques || []).some((b) => b.t === "c" && b.letra !== undefined && !b.k));
  if (!pend.length) return;
  migrandoCad = true;
  try { for (const k of pend) await guardarCadena(k.id, { bloques: structuredClone(k.bloques) }); } catch (e) { console.error(e); }
  migrandoCad = false;
}
// Guarda una canción: letra sin acordes para todos + letra completa protegida
function escribirCancion(b, ref, datos, nueva = false) {
  const { letra, ...resto } = datos;
  const cuerpo = { ...resto, letra: soloLetra(letra), sinAcordes: true };
  if (nueva) b.set(ref, cuerpo); else b.update(ref, cuerpo);
  b.set(doc(db, "acordes", ref.id), { letra });
}

// ---------- Papelera: lo borrado se guarda 30 días y se puede restaurar ----------
const TIPOS_PAP = { cancion: ["canciones", "Canción", "a"], cadena: ["cadenas", "Cadena", "a"], evento: ["eventos", "Evento", "o"] };
async function aPapelera(tipo, obj, titulo) {
  const { id, ...datos } = obj;
  const b = writeBatch(db);
  b.set(doc(db, "papelera", `${tipo}_${id}`), { tipo, ref: id, titulo: titulo || "", datos: JSON.parse(JSON.stringify(datos)), por: perfil?.nombre || "", fecha: hoyISO(), creado: serverTimestamp() });
  b.delete(doc(db, TIPOS_PAP[tipo][0], id));
  if (tipo === "cancion") b.delete(doc(db, "acordes", id));
  await b.commit();
  aviso(`${TIPOS_PAP[tipo][1]} enviad${TIPOS_PAP[tipo][2]} a la papelera`, { texto: "Deshacer", fn: () => restaurarDePapelera(`${tipo}_${id}`) });
}
async function restaurarDePapelera(pid, item) {
  try {
    if (!item) { const s = await getDoc(doc(db, "papelera", pid)); if (!s.exists()) return aviso("Ya no está en la papelera"); item = s.data(); }
    const b = writeBatch(db);
    const ref = doc(db, TIPOS_PAP[item.tipo][0], item.ref);
    if (item.tipo === "cancion") escribirCancion(b, ref, { ...item.datos, letra: item.datos.letra || "", actualizado: serverTimestamp() }, true);
    else b.set(ref, { ...item.datos, actualizado: serverTimestamp() });
    b.delete(doc(db, "papelera", pid));
    await b.commit();
    aviso(`${TIPOS_PAP[item.tipo][1]} restaurad${TIPOS_PAP[item.tipo][2]}`);
  } catch (e) { fallo(e, "No se pudo restaurar."); }
}
async function abrirPapelera() {
  $("papLista").innerHTML = `<p class="hint">Cargando…</p>`;
  $("dlgPapelera").showModal();
  try {
    const snap = await getDocs(collection(db, "papelera"));
    const limite = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    const items = [];
    for (const d of snap.docs) {
      const x = d.data();
      if (x.fecha && x.fecha < limite) { deleteDoc(doc(db, "papelera", d.id)).catch(() => {}); continue; }
      items.push({ pid: d.id, ...x });
    }
    items.sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));
    $("papLista").innerHTML = items.length ? items.map((x) => `<div class="pap-item">
        <div class="info"><strong>${esc(x.titulo || "Sin nombre")}</strong><span class="meta">${TIPOS_PAP[x.tipo]?.[1] || ""} · borrad${TIPOS_PAP[x.tipo]?.[2] || "o"} el ${esc(fechaLarga(x.fecha))}${x.por ? " por " + esc(x.por) : ""}</span></div>
        <button class="chico" data-rest="${esc(x.pid)}">Restaurar</button>
        <button class="chico peligro" data-def="${esc(x.pid)}">Borrar para siempre</button></div>`).join("")
      : `<p class="hint">La papelera está vacía. Lo que borres queda aquí 30 días.</p>`;
    $("papLista").onclick = async (e) => {
      const r = e.target.closest("[data-rest]"), dd = e.target.closest("[data-def]");
      if (r) { await restaurarDePapelera(r.dataset.rest, items.find((x) => x.pid === r.dataset.rest)); abrirPapelera(); }
      if (dd && await preguntar("Se borrará para siempre y no se podrá recuperar. ¿Continuar?")) { try { await deleteDoc(doc(db, "papelera", dd.dataset.def)); abrirPapelera(); } catch (err) { fallo(err); } }
    };
  } catch (e) { fallo(e, "No se pudo abrir la papelera."); }
}

// Errores registrados (solo el administrador los ve)
async function abrirErrores() {
  $("errLista").innerHTML = `<p class="hint">Cargando…</p>`;
  $("dlgErrores").showModal();
  try {
    const snap = await getDocs(collection(db, "errores"));
    const items = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.fecha || "").localeCompare(a.fecha || "")).slice(0, 40);
    $("errLista").innerHTML = items.length ? items.map((x) => `<details class="err-item"><summary><strong>${esc(x.nombre || "Alguien")}</strong> · ${esc(new Date(x.fecha).toLocaleString("es"))}<br><span class="meta">${esc(x.msg)}</span></summary>
      <p class="meta">Dónde: ${esc(x.donde || "—")} · ${esc(x.version || "")}</p><p class="meta">${esc(x.aparato || "")}</p>${x.pila ? `<pre class="mono">${esc(x.pila)}</pre>` : ""}</details>`).join("")
      : `<p class="hint">No hay errores registrados. Todo va bien.</p>`;
    $("btnBorrarErrores").hidden = !items.length;
    $("btnBorrarErrores").onclick = async () => {
      try { for (const d of snap.docs) await deleteDoc(doc(db, "errores", d.id)); aviso("Lista de errores vaciada"); $("dlgErrores").close(); } catch (e) { fallo(e); }
    };
  } catch (e) { fallo(e, "No se pudo leer la lista de errores."); }
}

// Cambiar mi contraseña
async function cambiarClave(ev) {
  ev.preventDefault();
  const f = ev.target, nueva = f.nueva.value, rep = f.repetir.value;
  const err = $("claveErr");
  err.textContent = "";
  if (nueva.length < 6) { err.textContent = "La contraseña nueva necesita al menos 6 caracteres."; return; }
  if (nueva !== rep) { err.textContent = "Las dos contraseñas nuevas no coinciden."; return; }
  try {
    await reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(auth.currentUser.email, f.actual.value));
    await updatePassword(auth.currentUser, nueva);
    f.reset(); $("dlgClave").close(); aviso("Contraseña cambiada");
  } catch (e) {
    const c = e?.code || "";
    err.textContent = /wrong-password|invalid-credential/.test(c) ? "La contraseña actual no es correcta."
      : /too-many-requests/.test(c) ? "Demasiados intentos. Espera unos minutos."
      : /weak-password/.test(c) ? "Esa contraseña es muy débil. Usa otra más larga."
      : "No se pudo cambiar. Revisa tu conexión.";
  }
}

// ---------- Navegación ----------
const TITULOS = { inicio: "Inicio", canciones: "Canciones", cadenas: "Cadenas", agenda: "Agenda", equipo: "Equipo" };
function ir(v) {
  vista = v;
  document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("activo", p.id === v));
  document.querySelectorAll(".barra button").forEach((b) => b.classList.toggle("activo", b.dataset.ver === v));
  $("hdrTitulo").textContent = TITULOS[v];
  pintarTodo();
  window.scrollTo(0, 0);
}
document.querySelector(".barra").addEventListener("click", (e) => { const v = e.target.closest("[data-ver]")?.dataset.ver; if (v) { if (v === "cadenas" && vista === "cadenas") cadenaAbierta = null; ir(v); } });
document.addEventListener("click", (e) => { const v = e.target.closest("[data-ir]")?.dataset.ir; if (v) ir(v); });

const cargado = new Set();
const silueta = (n, alto = 64) => Array.from({ length: n }, () => `<div class="silueta" style="height:${alto}px"></div>`).join("");
function pintarTodo() {
  if (!activo()) return;
  // Mientras llegan los datos, siluetas grises en lugar de pantallas vacías
  const listo = cargado.has("canciones") && cargado.has("cadenas") && cargado.has("eventos");
  if (!listo) {
    if (vista === "inicio") $("inicio").innerHTML = `<div class="silueta" style="height:40px;width:55%"></div>${silueta(1, 260)}${silueta(2)}`;
    if (vista === "canciones") $("lista").innerHTML = silueta(6);
    if (vista === "cadenas") $("cadenas").innerHTML = silueta(4, 80);
    if (vista === "agenda") $("agenda").innerHTML = silueta(3, 110);
    return;
  }
  const pend = miembros.filter((m) => m.rol === "pendiente").length;
  $("pendCuenta").textContent = esDirector() && pend ? pend : "";
  if (vista === "inicio") pintarInicio();
  if (vista === "canciones") { pintarChips(); pintarLista(); }
  if (vista === "cadenas") pintarCadenas();
  if (vista === "agenda") pintarAgenda();
  if (vista === "equipo") pintarEquipo();
  if ($("dlgElegir").open) pintarElegir();
  if (!$("dir").hidden) pintarDir();
  if (!$("vivo").hidden) $("vhoja").hidden = !cancionesDe(origenSala()).length;
}

// ---------- Inicio ----------
function tarjetaEvento(ev, { compacta = false } = {}) {
  const f = fechaDe(ev.fecha);
  const asig = ev.asignados || [];
  const mio = asig.find((a) => a.uid === user.uid);
  const resp = ev.respuestas?.[user.uid];
  const cad = cadenaPorId(ev.cadenaId);
  const equipo = asig.map((a) => {
    const m = miembroPorId(a.uid);
    const r = ev.respuestas?.[a.uid];
    return `<li class="r-${r || "nada"}">${avHTML(m || { nombre: a.uid }, "mini-av")}${esc(m?.nombre || "Alguien")}<small>${esc(a.rol || "")}</small><span class="estado" aria-label="${r === "si" ? "Confirmó" : r === "no" ? "No puede" : "Sin responder"}">${r === "si" ? "✓" : r === "no" ? "✕" : "·"}</span></li>`;
  }).join("");
  return `<article class="evento t-${norm(ev.tipo)}">
    <div class="ev-fecha"><span class="d">${f.getDate()}</span><span class="m">${MESES[f.getMonth()].slice(0, 3)}</span></div>
    <div class="ev-info">
      <div class="ev-cab"><span class="tipo">${esc(ev.tipo)}</span>${ev.hora ? `<span class="meta">${hora12(ev.hora)}</span>` : ""}</div>
      <h3>${esc(ev.titulo)}</h3>
      <p class="meta">${esc(fechaLarga(ev.fecha))}${ev.lugar ? ", " + esc(ev.lugar) : ""}</p>
      ${mio ? `<div class="mi-turno"><span>Te toca: <strong>${esc(mio.rol || "servir")}</strong></span>
        <span class="resp"><button data-resp="si" data-ev="${ev.id}" class="${resp === "si" ? "on si" : ""}">Confirmo</button><button data-resp="no" data-ev="${ev.id}" class="${resp === "no" ? "on no" : ""}">No puedo</button></span>
        ${miCambioHTML(ev)}</div>` : ""}
      ${cambiosHTML(ev)}
      ${cad ? `<div class="ev-cad"><button data-abrir-cad="${cad.id}" class="link">Cadena: ${esc(cad.nombre || "Sin nombre")}</button><button data-tocar="${cad.id}" class="chico">Tocar</button></div>` : ""}
      ${!compacta && ev.notas ? `<p class="notas">${esc(ev.notas)}</p>` : ""}
      ${!compacta && asig.length ? `<ul class="ev-equipo">${equipo}</ul>` : ""}
      ${!compacta ? `<div class="ev-acc">${menuMas(`<button data-ics="${ev.id}" role="menuitem">Añadir a mi calendario</button><button data-comp-ev="${ev.id}" role="menuitem">Compartir</button>${esDirector() ? `<button data-edit-ev="${ev.id}" role="menuitem">Editar evento</button>` : ""}`, "Más opciones del evento", { texto: true, chico: true })}</div>` : ""}
    </div>
  </article>`;
}

// Pantallas vacías: dicen qué hacer y dan el botón para hacerlo
const ICO_VACIO = {
  canciones: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  cadenas: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  agenda: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  buscar: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>'
};
function vacioHTML({ icono = "canciones", titulo, texto = "", botones = [] }) {
  return `<div class="vacio vacio-guia"><svg class="vacio-ico" viewBox="0 0 24 24" aria-hidden="true">${ICO_VACIO[icono] || ""}</svg>
    <strong>${esc(titulo)}</strong>${texto ? `<p>${texto}</p>` : ""}
    ${botones.length ? `<div class="vacio-acc">${botones.map(([accion, txt, principal]) => `<button data-vacio="${accion}" class="${principal ? "principal" : ""}">${esc(txt)}</button>`).join("")}</div>` : ""}</div>`;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-vacio]"); if (!b) return;
  const a = b.dataset.vacio;
  if (a === "cancion") { ir("canciones"); abrirEditorCancion(); }
  else if (a === "importar") $("archivoImportar").click();
  else if (a === "youtube") $("btnYoutube").click();
  else if (a === "limpiar") { $("buscar").value = ""; filtro = "Todas"; pintarCanciones(); }
  else if (a === "cadena") { ir("cadenas"); setTimeout(() => $("btnNuevaCad")?.click(), 30); }
  else if (a === "evento") { ir("agenda"); setTimeout(() => $("btnNuevoEvento")?.click(), 30); }
  else if (a === "pasados") { vistaAgenda = "pasados"; pintarAgenda(); }
});

// Menú "⋯ Más": agrupa las acciones secundarias para no llenar la pantalla de botones
const ICO_MAS = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>`;
const menuMas = (items, etiqueta = "Más opciones", { texto = false, chico = false } = {}) => items.trim() ? `<details class="menu-mas${chico ? " chico" : ""}"><summary aria-label="${esc(etiqueta)}">${ICO_MAS}${texto ? `<span class="menu-txt">Más</span>` : ""}</summary><div class="menu-pop" role="menu">${items}</div></details>` : "";
document.addEventListener("click", (e) => {
  document.querySelectorAll("details.menu-mas[open]").forEach((d) => { if (!d.contains(e.target) || e.target.closest(".menu-pop button")) d.open = false; });
});
// Si no cabe hacia abajo (por la barra de abajo), el menú se abre hacia arriba
document.addEventListener("toggle", (e) => {
  const d = e.target;
  if (!d.matches?.("details.menu-mas") || !d.open) return;
  const pop = d.querySelector(".menu-pop"); d.classList.remove("arriba");
  const r = pop.getBoundingClientRect(), barra = document.querySelector(".barra")?.getBoundingClientRect();
  const limite = barra && barra.top > innerHeight / 2 ? barra.top : innerHeight;
  if (r.bottom > limite - 8 && d.getBoundingClientRect().top > r.height + 16) d.classList.add("arriba");
}, true);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") document.querySelectorAll("details.menu-mas[open]").forEach((d) => { d.open = false; d.querySelector("summary").focus(); }); });

// ---------- Cambio de turno ----------
// Quien no puede pide que lo cubran (cambios.{uid}); otro se ofrece (ofertas.{uid}); el administrador aprueba.
const cambiosAbiertos = (ev) => Object.entries(ev.cambios || {}).filter(([uid]) => (ev.asignados || []).some((a) => a.uid === uid));
const ofertasPara = (ev, uid) => Object.entries(ev.ofertas || {}).filter(([, o]) => o?.para === uid).map(([quien]) => quien);
function miCambioHTML(ev) {
  if (ev.fecha < hoyISO()) return "";
  const pedido = ev.cambios?.[user.uid];
  if (!pedido) return ev.respuestas?.[user.uid] === "no" ? `<button class="link chico pedir-cubrir" data-cambio="pedir" data-ev="${ev.id}">Pedir que alguien me cubra</button>` : "";
  const ofs = ofertasPara(ev, user.uid).map((u) => miembroPorId(u)?.nombre).filter(Boolean);
  return `<p class="cambio-mio">${ofs.length ? `<b>${esc(ofs.join(", "))}</b> ${ofs.length === 1 ? "se ofreció" : "se ofrecieron"} a cubrirte. Falta que el administrador lo apruebe.` : "Buscando quién te cubra…"} <button class="link chico" data-cambio="cancelar" data-ev="${ev.id}">Cancelar</button></p>`;
}
function cambiosHTML(ev) {
  if (ev.fecha < hoyISO()) return "";
  const filas = cambiosAbiertos(ev).filter(([uid]) => uid !== user.uid || esDirector()).map(([uid, c]) => {
    const quien = miembroPorId(uid); if (!quien) return "";
    const ofs = ofertasPara(ev, uid);
    let acc = "";
    if (esDirector()) acc = ofs.length
      ? ofs.map((o) => `<span class="cambio-of">${esc(miembroPorId(o)?.nombre || "Alguien")} se ofrece <button class="chico principal" data-cambio="aprobar" data-ev="${ev.id}" data-para="${uid}" data-quien="${o}">Aprobar</button></span>`).join("")
      : `<span class="meta">Nadie se ha ofrecido todavía</span>`;
    else if (ev.ofertas?.[user.uid]?.para === uid) acc = `<span class="meta">Te ofreciste. Falta que el administrador lo apruebe.</span> <button class="link chico" data-cambio="retirar" data-ev="${ev.id}">Retirar</button>`;
    else acc = `<button class="chico" data-cambio="ofrecer" data-ev="${ev.id}" data-para="${uid}">Yo lo cubro</button>`;
    return `<div class="cambio">${avHTML(quien, "mini-av")}<span class="cambio-txt"><b>${esc(quien.nombre.split(" ")[0])}</b> busca quién lo cubra en <b>${esc(c.rol || "su turno")}</b></span><span class="cambio-acc">${acc}</span></div>`;
  }).join("");
  return filas ? `<div class="ev-cambios">${filas}</div>` : "";
}
// En Inicio: los pedidos de cambio de los próximos eventos
function cambiosInicioHTML(prox) {
  const evs = prox.filter((ev) => cambiosAbiertos(ev).some(([uid]) => uid !== user.uid || esDirector()));
  if (!evs.length) return "";
  return `<section class="ini-card cambios-ini"><h2 class="sec-t">Cambios de turno</h2>${evs.map((ev) => `<p class="meta">${esc(ev.titulo)}, ${esc(fechaLarga(ev.fecha))}</p>${cambiosHTML(ev)}`).join("")}</section>`;
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-cambio]"); if (!b) return;
  const ev = eventos.find((x) => x.id === b.dataset.ev); if (!ev) return;
  const ref = doc(db, "eventos", ev.id), a = b.dataset.cambio;
  b.disabled = true;
  try {
    if (a === "pedir") {
      const mio = (ev.asignados || []).find((x) => x.uid === user.uid);
      await updateDoc(ref, { [`cambios.${user.uid}`]: { rol: mio?.rol || "", fecha: hoyISO() }, [`respuestas.${user.uid}`]: "no" });
      aviso("Listo: el equipo verá que buscas quién te cubra");
    } else if (a === "cancelar") {
      await updateDoc(ref, { [`cambios.${user.uid}`]: deleteField() }); aviso("Pedido de cambio cancelado");
    } else if (a === "ofrecer") {
      await updateDoc(ref, { [`ofertas.${user.uid}`]: { para: b.dataset.para, fecha: hoyISO() } });
      aviso("Te ofreciste. El administrador lo aprobará.");
    } else if (a === "retirar") {
      await updateDoc(ref, { [`ofertas.${user.uid}`]: deleteField() }); aviso("Retiraste tu oferta");
    } else if (a === "aprobar" && esDirector()) {
      const para = b.dataset.para, quien = b.dataset.quien;
      const asignados = (ev.asignados || []).map((x) => (x.uid === para ? { ...x, uid: quien } : x));
      const cambios = { [`cambios.${para}`]: deleteField(), [`ofertas.${quien}`]: deleteField(), [`respuestas.${quien}`]: "si", [`respuestas.${para}`]: deleteField() };
      // Las demás ofertas para esa persona ya no sirven
      for (const o of ofertasPara(ev, para)) if (o !== quien) cambios[`ofertas.${o}`] = deleteField();
      await updateDoc(ref, { asignados, ...cambios });
      aviso(`Aprobado: ${miembroPorId(quien)?.nombre || "la persona"} cubre a ${miembroPorId(para)?.nombre || "la otra persona"}`);
    }
  } catch (err) { fallo(err); }
  finally { b.disabled = false; }
});
// Avisos: al administrador cuando alguien se ofrece; a los demás cuando alguien pide que lo cubran
function avisarCambios() {
  const vistos = new Set(leer("gda_cambios_vistos", []));
  const nuevos = [];
  for (const ev of eventos.filter((x) => x.fecha >= hoyISO())) {
    for (const [uid, c] of cambiosAbiertos(ev)) {
      const k = `c:${ev.id}:${uid}`;
      if (uid !== user.uid && !vistos.has(k)) { nuevos.push(k); avisar("Piden un cambio de turno", `${miembroPorId(uid)?.nombre || "Alguien"} busca quién lo cubra en ${c.rol || "su turno"} (${ev.titulo}, ${fechaLarga(ev.fecha)})`, k); }
    }
    if (esDirector()) for (const [quien, o] of Object.entries(ev.ofertas || {})) {
      const k = `o:${ev.id}:${quien}:${o?.para}`;
      if (!vistos.has(k)) { nuevos.push(k); avisar("Cambio de turno por aprobar", `${miembroPorId(quien)?.nombre || "Alguien"} se ofrece a cubrir a ${miembroPorId(o?.para)?.nombre || "otra persona"} (${ev.titulo})`, k); }
    }
  }
  if (nuevos.length) guardar("gda_cambios_vistos", [...vistos, ...nuevos].slice(-200));
}

// Tarjeta grande del próximo culto o ensayo: sus canciones, quién sirve y botones para ensayar o empezar
function tarjetaProximo(ev) {
  const f = fechaDe(ev.fecha);
  const hoy = hoyISO() === ev.fecha;
  const dias = Math.round((f - fechaDe(hoyISO())) / 864e5);
  const cuando = hoy ? "Hoy" : dias === 1 ? "Mañana" : `En ${dias} días`;
  const cad = cadenaPorId(ev.cadenaId);
  const cans = cad ? (cad.bloques || []).filter((b) => b.t === "c" && porId(b.id)).map((b) => ({ c: porId(b.id), semis: semisBloque(b, cad) })) : [];
  const mio = (ev.asignados || []).find((a) => a.uid === user.uid);
  const resp = ev.respuestas?.[user.uid];
  const conf = (ev.asignados || []).filter((a) => ev.respuestas?.[a.uid] === "si").length;
  return `<article class="proximo t-${norm(ev.tipo)}">
    <div class="px-cab">
      <span class="px-cuando">${cuando}</span>
      <h2>${esc(ev.titulo)}</h2>
      <p>${esc(fechaLarga(ev.fecha))}${ev.hora ? `, ${hora12(ev.hora)}` : ""}${ev.lugar ? ` · ${esc(ev.lugar)}` : ""}</p>
    </div>
    ${mio ? `<div class="mi-turno"><span>Te toca: <strong>${esc(mio.rol || "servir")}</strong></span>
      <span class="resp"><button data-resp="si" data-ev="${ev.id}" class="${resp === "si" ? "on si" : ""}">Confirmo</button><button data-resp="no" data-ev="${ev.id}" class="${resp === "no" ? "on no" : ""}">No puedo</button></span></div>` : ""}
    ${cans.length ? `<ol class="px-canciones">${cans.map((x) => `<li><span>${esc(x.c.titulo)}</span>${veAcordes() && x.c.tono ? `<small class="tono">${esc(tonoTranspuesto(x.c.tono, x.semis, notacion))}</small>` : ""}</li>`).join("")}</ol>`
      : `<p class="meta">${esDirector() ? "Aún no tiene cadena. Edita el evento para asignarle una." : "Aún no tiene canciones asignadas."}</p>`}
    ${(ev.asignados || []).length ? `<p class="meta">${conf} de ${(ev.asignados || []).length} confirmaron</p>` : ""}
    <div class="px-acc">
      ${cad && cans.length ? `<button data-tocar="${cad.id}" class="principal">Ensayar</button>` : ""}
      ${cad && cans.length && esDirector() && !envivo?.activa ? `<button data-vivo-cad="${cad.id}" class="vivo-mini">Empezar En vivo</button>` : ""}
      ${cad ? `<button data-abrir-cad="${cad.id}">Ver cadena</button>` : ""}
    </div>
  </article>`;
}
$("inicio").addEventListener("click", (e) => { const b = e.target.closest("[data-vivo-cad]"); if (b) crearSala({ cadId: b.dataset.vivoCad }); });
function pintarInicio() {
  const hoy = hoyISO();
  const prox = eventos.filter((e) => e.fecha >= hoy);
  const mios = prox.filter((e) => (e.asignados || []).some((a) => a.uid === user.uid));
  const sinResp = mios.filter((e) => !e.respuestas?.[user.uid]).length;
  const nombre = (perfil.nombre || "").split(" ")[0];
  $("inicio").innerHTML = `
    <div class="saludo">
      <h2>Hola, ${esc(nombre)}</h2>
      <p class="meta">${sinResp ? `Tienes ${sinResp} ${sinResp === 1 ? "turno" : "turnos"} sin confirmar.` : mios.length ? "Todos tus turnos están confirmados." : "No tienes turnos asignados próximamente."}</p>
      ${versiculoHTML()}
    </div>
    ${mensajeHTML()}
    ${hayCadenaLocal() && esDirector() ? `<button class="banda" id="migrar">Hay una cadena guardada en este dispositivo de la versión anterior. Guardarla en la nube</button>` : ""}
    ${(() => { const cs = proximosCumples(7); return cs.length ? `<div class="cumples">${cs.map(({ m, falta }) => `<div class="cumple">${avHTML(m, "mini-av")}<span><strong>${esc(m.nombre)}</strong> ${falta === 0 ? "cumple años hoy" : falta === 1 ? "cumple años mañana" : `cumple años en ${falta} días`}</span></div>`).join("")}</div>` : ""; })()}
    ${prox[0] ? tarjetaProximo(prox[0]) : vacioHTML({ icono: "agenda", titulo: "No hay cultos ni ensayos programados", texto: esDirector() ? "Programa el próximo culto o ensayo y asigna quién sirve." : "Cuando el administrador programe un culto o ensayo, aparecerá aquí.", botones: esDirector() ? [["evento", "Nuevo evento", true]] : [] })}
    ${accesosHTML(prox)}
    ${perfilPendienteHTML()}
    ${cambiosInicioHTML(prox)}
    ${pendientesHTML(prox)}
    ${prox.length > 1 ? `<h2 class="sec-t">Próximos eventos</h2><div class="eventos">${prox.slice(1, 4).map((e) => tarjetaEvento(e, { compacta: true })).join("")}</div>` : ""}
    ${prox.length > 4 ? `<button class="link" data-ir="agenda">Ver toda la agenda</button>` : ""}
    <div class="ini-dos">${rescatarHTML()}${ultimoVivoHTML()}</div>
    <h2 class="sec-t">Cadenas recientes</h2>
    <div class="lista">${cadenas.slice(0, 3).map(filaCadena).join("") || vacioHTML({ icono: "cadenas", titulo: "Aún no hay cadenas", texto: "Una cadena es la lista de canciones de un culto o ensayo.", botones: esDirector() ? [["cadena", "Armar la primera", true]] : [] })}</div>
    <p class="cuenta-total">${canciones.length} canciones en el repertorio · ${miembros.filter((m) => m.rol !== "pendiente").length} en el equipo</p>`;
}
$("inicio").addEventListener("click", (e) => {
  if (e.target.id === "migrar") return migrarLocal();
  const b = e.target.closest("[data-acc],[data-pend],#btnMensaje,[data-ens]");
  if (!b) return;
  if (b.id === "btnMensaje") return abrirMensaje();
  if (b.dataset.ens) return abrirEscenario(`__una:${b.dataset.ens}`, 0);
  if (b.dataset.pend) return abrirPendientes(b.dataset.pend);
  const a = b.dataset.acc;
  if (a === "cadena") { ir("cadenas"); setTimeout(() => $("btnNuevaCad")?.click(), 50); }
  else if (a === "evento") { ir("agenda"); abrirEvento(null); }
  else if (a === "cancion") { ir("canciones"); $("btnNuevaCancion").click(); }
  else if (a === "buscar") { ir("canciones"); setTimeout(() => $("buscar").focus(), 50); }
  else if (a === "fechas") abrirMisFechas();
  else if (a === "foto" || a === "cumple") abrirPerfil();
});

// ---------- Inicio: versículo del día (Reina-Valera 1909, ortografía actualizada) ----------
const VERSICULOS = [
  ["Salmos 100:2", "Servid a Jehová con alegría: venid ante su acatamiento con regocijo."],
  ["Salmos 150:6", "Todo lo que respira alabe a JAH. Aleluya."],
  ["Salmos 95:1", "Venid, celebremos alegremente a Jehová: cantemos con júbilo a la roca de nuestra salud."],
  ["Salmos 96:1", "Cantad a Jehová canción nueva; cantad a Jehová, toda la tierra."],
  ["Salmos 34:1", "Bendeciré a Jehová en todo tiempo; su alabanza será siempre en mi boca."],
  ["Salmos 104:33", "A Jehová cantaré en mi vida: a mi Dios salmearé mientras viviere."],
  ["Salmos 33:3", "Cantadle canción nueva: hacedlo bien tañendo con júbilo."],
  ["Juan 4:24", "Dios es Espíritu; y los que le adoran, en espíritu y en verdad es necesario que adoren."],
  ["Salmos 147:1", "Alabad a JAH, porque es bueno cantar salmos a nuestro Dios; porque suave y hermosa es la alabanza."],
  ["Hebreos 13:15", "Así que, ofrezcamos por medio de él a Dios siempre sacrificio de alabanza, es a saber, fruto de labios que confiesen a su nombre."],
  ["Salmos 92:1", "Bueno es alabar a Jehová, y cantar salmos a tu nombre, oh Altísimo."],
  ["Salmos 145:3", "Grande es Jehová y digno de suprema alabanza: y su grandeza es inescrutable."],
  ["Salmos 29:2", "Dad a Jehová la gloria debida a su nombre: humillaos a Jehová en el glorioso santuario."],
  ["Efesios 5:19", "Hablando entre vosotros con salmos, y con himnos, y canciones espirituales, cantando y alabando al Señor en vuestros corazones."],
  ["Salmos 22:3", "Tú empero eres santo, tú que habitas entre las alabanzas de Israel."],
  ["Salmos 63:3", "Porque mejor es tu misericordia que la vida: mis labios te alabarán."]
];
function versiculoHTML() {
  const d = new Date(), dia = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5);
  const [cita, texto] = VERSICULOS[dia % VERSICULOS.length];
  return `<p class="versiculo">“${esc(texto)}” <span>${esc(cita)} · RV 1909</span></p>`;
}

// ---------- Inicio: mensaje del director para todo el equipo ----------
function mensajeHTML() {
  const m = ministerio?.mensaje;
  const texto = (m?.texto || "").trim();
  if (!texto && !esDirector()) return "";
  if (!texto) return `<button class="msg-dir vacio-msg" id="btnMensaje">${ico("mas")}<span>Escribe un mensaje para el equipo: ensayos, avisos o una palabra de ánimo. Saldrá aquí para todos.</span></button>`;
  return `<div class="msg-dir">
      <div class="msg-cab"><strong>Mensaje del director</strong>${esDirector() ? `<button class="chico suave" id="btnMensaje">Editar</button>` : ""}</div>
      <p>${esc(texto).replace(/\n/g, "<br>")}</p>
      <span class="meta">${esc(m.por || "")}${m.fecha ? ` · ${esc(fechaLarga(m.fecha))}` : ""}</span>
    </div>`;
}
function abrirMensaje() {
  $("formMensaje").texto.value = ministerio?.mensaje?.texto || "";
  $("dlgMensaje").showModal();
}
$("formMensaje").addEventListener("submit", async (e) => {
  e.preventDefault();
  const texto = e.target.texto.value.trim().slice(0, 600);
  try {
    await updateDoc(doc(db, "config", "ministerio"), { mensaje: { texto, por: perfil.nombre || "", fecha: hoyISO() } });
    $("dlgMensaje").close(); aviso(texto ? "Mensaje publicado para el equipo" : "Mensaje quitado");
  } catch (err) { fallo(err); }
});

// ---------- Inicio: accesos rápidos según el rol ----------
function accesosHTML(prox) {
  const conCad = prox.find((e) => e.cadenaId && cadenaPorId(e.cadenaId));
  const items = esDirector()
    ? [["cadena", "lista", "Nueva cadena"], ["evento", "calendario", "Nuevo evento"], ["cancion", "mas", "Agregar canción"], ["buscar", "buscar", "Buscar canción"]]
    : [["buscar", "buscar", "Buscar canción"], ...(conCad ? [["ens:" + conCad.cadenaId, "auriculares", "Ensayar la próxima cadena"]] : []), ["fechas", "calendario", "Mis fechas no disponibles"]];
  return `<div class="accesos">${items.map(([k, i, t]) => k.startsWith("ens:")
    ? `<button class="acceso" data-tocar="${esc(k.slice(4))}">${icoAcc(i)}<span>${t}</span></button>`
    : `<button class="acceso" data-acc="${k}">${icoAcc(i)}<span>${t}</span></button>`).join("")}</div>`;
}
const ICO_ACC = {
  lista: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.3"/><circle cx="4.5" cy="12" r="1.3"/><circle cx="4.5" cy="18" r="1.3"/>',
  calendario: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  buscar: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
  auriculares: '<path d="M4 15v-3a8 8 0 0116 0v3"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/>'
};
const icoAcc = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICO_ACC[n]}</svg>`;

// ---------- Inicio: completa tu perfil (hasta terminarlo) ----------
function perfilPendienteHTML() {
  const pasos = [
    ["foto", "Sube tu foto", !!perfil.foto],
    ["cumple", "Pon tu cumpleaños", !!perfil.cumple],
    ["fechas", "Marca tus fechas no disponibles", Array.isArray(perfil.noDisponible)]
  ];
  const hechos = pasos.filter((x) => x[2]).length;
  if (hechos === pasos.length) return "";
  return `<div class="ini-card completa">
      <div class="msg-cab"><strong>Completa tu perfil</strong><span class="meta">${hechos} de ${pasos.length}</span></div>
      <div class="barra-prog" aria-hidden="true"><i style="width:${Math.round((hechos / pasos.length) * 100)}%"></i></div>
      ${pasos.map(([k, t, ok]) => `<button class="paso-perfil ${ok ? "hecho" : ""}" data-acc="${k}" ${ok ? "disabled" : ""}><span class="check-c" aria-hidden="true">${ok ? ico("check") : ""}</span>${t}${ok ? '<span class="sr-only"> (listo)</span>' : ""}</button>`).join("")}
    </div>`;
}

// ---------- Inicio: pendientes del administrador ----------
function listasPendientes(prox) {
  const sinTono = canciones.filter((c) => !c.tono), sinDur = canciones.filter((c) => !c.duracion), sinMat = canciones.filter((c) => !enlacesDe(c).length);
  const sinResp = [];
  for (const ev of prox) for (const a of ev.asignados || []) if (!ev.respuestas?.[a.uid]) sinResp.push({ ev, a, m: miembros.find((x) => x.id === a.uid) });
  return { sinTono, sinDur, sinMat, sinResp, solicitudes: miembros.filter((m) => m.rol === "pendiente") };
}
function pendientesHTML(prox) {
  if (!esDirector()) return "";
  const p = listasPendientes(prox);
  const filas = [
    ["solicitudes", p.solicitudes.length, p.solicitudes.length === 1 ? "persona pide entrar al ministerio" : "personas piden entrar al ministerio"],
    ["resp", p.sinResp.length, p.sinResp.length === 1 ? "turno sin responder" : "turnos sin responder"],
    ["tono", p.sinTono.length, p.sinTono.length === 1 ? "canción sin tono" : "canciones sin tono"],
    ["dur", p.sinDur.length, p.sinDur.length === 1 ? "canción sin duración" : "canciones sin duración"],
    ["mat", p.sinMat.length, p.sinMat.length === 1 ? "canción sin material de ensayo" : "canciones sin material de ensayo"]
  ].filter((x) => x[1]);
  return `<div class="ini-card pendientes">
      <div class="msg-cab"><strong>Pendientes</strong>${filas.length ? "" : '<span class="meta">Todo al día</span>'}</div>
      ${filas.length ? filas.map(([k, n, t]) => `<button class="pend-fila" data-pend="${k}"><b>${n}</b><span>${t}</span>${ico("der")}</button>`).join("") : `<p class="meta">No hay nada pendiente por organizar.</p>`}
    </div>`;
}
function abrirPendientes(tipo) {
  if (tipo === "solicitudes") return ir("equipo");
  const p = listasPendientes(eventos.filter((e) => e.fecha >= hoyISO()));
  const tit = { resp: "Turnos sin responder", tono: "Canciones sin tono", dur: "Canciones sin duración", mat: "Canciones sin material de ensayo" }[tipo];
  $("pendTit").textContent = tit;
  $("pendLista").innerHTML = tipo === "resp"
    ? p.sinResp.map(({ ev, a, m }) => `<div class="pap-item"><div class="info"><strong>${esc(m?.nombre || "Alguien")}</strong><span class="meta">${esc(ev.titulo || "Evento")} · ${esc(fechaLarga(ev.fecha))}${a.rol ? ` · ${esc(a.rol)}` : ""}</span></div></div>`).join("")
    : (tipo === "tono" ? p.sinTono : tipo === "dur" ? p.sinDur : p.sinMat).map((c) => `<div class="pap-item"><div class="info"><strong>${esc(c.titulo)}</strong><span class="meta">${esc(c.artista || c.seccion || "")}</span></div><button class="chico" data-pend-ed="${esc(c.id)}">Completar</button></div>`).join("");
  $("pendLista").onclick = (e) => { const b = e.target.closest("[data-pend-ed]"); if (b) { $("dlgPendientes").close(); abrirEditorCancion(b.dataset.pendEd); } };
  $("dlgPendientes").showModal();
}

// ---------- Inicio: canciones para rescatar y último En vivo ----------
function rescatarHTML() {
  if (!canciones.length) return "";
  const ultima = new Map();
  for (const h of historial) for (const id of h.canciones || []) if (!ultima.has(id) || h.fecha > ultima.get(id)) ultima.set(id, h.fecha);
  const lista = canciones.map((c) => [c, ultima.get(c.id) || ""]).sort((a, b) => a[1].localeCompare(b[1]) || String(a[0].titulo).localeCompare(String(b[0].titulo), "es")).slice(0, 3);
  return `<div class="ini-card">
      <div class="msg-cab"><strong>Canciones para rescatar</strong></div>
      <p class="meta">Las que hace más tiempo no se cantan en vivo.</p>
      ${lista.map(([c, f]) => `<div class="resc-fila"><div class="info"><strong>${esc(c.titulo)}</strong><span class="meta">${f ? `Última vez ${haceTxt(f)}` : "Nunca en vivo"}</span></div><button class="chico" data-ens="${esc(c.id)}">${icoAcc("auriculares")}Ensayar</button></div>`).join("")}
    </div>`;
}
function ultimoVivoHTML() {
  const h = [...historial].sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""))[0];
  if (!h) return "";
  const titulos = (h.canciones || []).map((id) => porId(id)?.titulo).filter(Boolean);
  return `<div class="ini-card">
      <div class="msg-cab"><strong>Último En vivo</strong><span class="meta">${esc(fechaLarga(h.fecha))}</span></div>
      <p class="meta">${esc(h.evento || "En vivo")}${h.director ? ` · dirigió ${esc(h.director)}` : ""}</p>
      <ol class="ult-lista">${titulos.slice(0, 8).map((t) => `<li>${esc(t)}</li>`).join("")}</ol>
      ${titulos.length > 8 ? `<p class="meta">y ${titulos.length - 8} más</p>` : ""}
    </div>`;
}

// Respuestas y acciones de eventos (en cualquier panel)
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-resp],[data-ics],[data-comp-ev],[data-edit-ev],[data-abrir-cad],[data-tocar]");
  if (!b) return;
  const d = b.dataset;
  if (d.resp) {
    const ev = eventos.find((x) => x.id === d.ev);
    const nuevo = ev?.respuestas?.[user.uid] === d.resp ? "" : d.resp;
    try { await updateDoc(doc(db, "eventos", d.ev), { [`respuestas.${user.uid}`]: nuevo }); aviso(nuevo === "si" ? "Confirmado. ¡Gracias!" : nuevo === "no" ? "Avisado al director" : "Respuesta quitada"); }
    catch (err) { fallo(err); }
  }
  if (d.ics) descargarIcs(eventos.find((x) => x.id === d.ics));
  if (d.compEv) compartirEvento(eventos.find((x) => x.id === d.compEv));
  if (d.editEv) abrirEvento(eventos.find((x) => x.id === d.editEv));
  if (d.abrirCad) { cadenaAbierta = d.abrirCad; ir("cadenas"); }
  if (d.tocar) abrirEscenario(d.tocar, 0);
});

// ---------- Canciones ----------
let filtro = "Todas";
let listaLimite = 40; // el repertorio se dibuja por partes; "Mostrar más" suma 40
function pintarChips() {
  $("chips").innerHTML = ["Todas", ...SECCIONES].map((s) => `<button class="chip ${s === filtro ? "on" : ""}" data-s="${s}">${s}</button>`).join("");
}
const coincide = (c, q, f) => (f === "Todas" || c.seccion === f) && (!q || norm(`${c.titulo} ${c.artista || ""} ${c.letra}`).includes(q));
function pintarLista() {
  const q = norm($("buscar").value);
  const est = estadisticas(), orden = $("orden").value;
  const vis = canciones.filter((c) => coincide(c, q, filtro));
  if (orden === "mas") vis.sort((a, b) => (est.get(b.id)?.veces || 0) - (est.get(a.id)?.veces || 0));
  if (orden === "antes") vis.sort((a, b) => (est.get(a.id)?.ultima || "").localeCompare(est.get(b.id)?.ultima || ""));
  if (!vis.length) {
    $("lista").innerHTML = canciones.length
      ? vacioHTML({ icono: "buscar", titulo: "Ninguna canción coincide", texto: "Prueba con otra palabra o quita el filtro.", botones: [["limpiar", "Ver todas las canciones"]] })
      : esDirector()
        ? vacioHTML({ titulo: "El repertorio está vacío", texto: "Agrega tus canciones una por una, desde YouTube o importa tus PDF con varias canciones a la vez.", botones: [["cancion", "Agregar canción", true], ["importar", "Importar PDF"]] })
        : vacioHTML({ titulo: "El repertorio está vacío", texto: "Cuando el administrador agregue canciones, aparecerán aquí." });
    return;
  }
  const mostrar = vis.slice(0, listaLimite), faltan = vis.length - mostrar.length;
  $("lista").innerHTML = mostrar.map((c) => `
    <button class="cancion" data-ver-c="${c.id}" data-sec="${esc(c.seccion)}">
      <span class="info"><strong>${esc(c.titulo)}</strong>
        <span class="meta"><span class="etq">${esc(c.seccion)}</span>${esc(c.artista || "")}</span>
        <span class="uso">${est.get(c.id) ? `Tocada ${est.get(c.id).veces} ${est.get(c.id).veces === 1 ? "vez" : "veces"} · última ${haceTxt(est.get(c.id).ultima)}` : "Aún no se ha tocado en vivo"}</span></span>
      <span class="datos">${!veAcordes() ? "" : c.tono ? `<span class="tono">${esc(tonoTranspuesto(c.tono, 0, notacion))}</span>` : ""}${c.bpm ? `<span class="bpm">${esc(c.bpm)} bpm</span>` : ""}${!veAcordes() || tieneAcordes(c.letra) ? "" : `<span class="sin-ac">solo letra</span>`}</span>
    </button>`).join("") + (faltan > 0 ? `<button class="mas-antiguos" data-mas-lista>Mostrar ${Math.min(40, faltan)} más (quedan ${faltan})</button>` : "");
}
$("chips").addEventListener("click", (e) => { const s = e.target.dataset.s; if (s) { filtro = s; listaLimite = 40; pintarChips(); pintarLista(); } });
$("buscar").addEventListener("input", () => { listaLimite = 40; pintarLista(); });
$("orden").addEventListener("change", () => { listaLimite = 40; pintarLista(); });
$("lista").addEventListener("click", (e) => {
  if (e.target.closest("[data-mas-lista]")) { listaLimite += 40; return pintarLista(); }
  const b = e.target.closest("[data-ver-c]"); if (b) abrirHoja(b.dataset.verC);
});

// Achica la letra si algún renglón (con sus acordes) no cabe en el ancho de la pantalla
function ajustarAncho(hojaEl) {
  hojaEl.style.setProperty("--fit", 1);
  if (hojaEl.classList.contains("sin-ac")) return;
  let peor = 1;
  hojaEl.querySelectorAll(".h-ac, .h-le").forEach((el) => { const w = el.clientWidth; if (w && el.scrollWidth > w) peor = Math.max(peor, el.scrollWidth / w); });
  if (peor > 1) hojaEl.style.setProperty("--fit", Math.max(0.55, (1 / peor) * 0.98).toFixed(3));
}
addEventListener("resize", () => { if (!$("esc").hidden) ajustarAncho($("escHoja")); if ($("dlgHoja").open) ajustarAncho($("hojaCuerpo")); });

// Barra de partes (Intro, Verso 1, Coro, Puente…) para saltar a cada parte
const NOMBRE_PARTE = { intro: "Intro", inst: "Instr.", verso: "Verso", precoro: "Pre-coro", coro: "Coro", puente: "Puente", solo: "Solo", final: "Final", tag: "Tag" };
function nombreChip(p, todas) {
  const base = NOMBRE_PARTE[p.tipo];
  if (!base) { const n = String(p.nombre || p.abrev).trim(); return n.length > 14 ? n.slice(0, 13) + "…" : n; }
  const num = (/\d+$/.exec(p.abrev) || [])[0];
  if (p.tipo === "verso") return `Verso ${num || 1}`;
  if (p.tipo === "coro") return todas.filter((x) => x.tipo === "coro").some((x) => x.abrev !== p.abrev) ? `Coro ${num || ""}`.trim() : "Coro";
  return base;
}
function chipsPartes(letra, activa = -2) {
  const ps = partesDe(letra);
  return ps.map((p, i) => `<button data-chip="${i}" data-tipo="${p.tipo}" style="--pc:${p.color}" class="${i === activa ? "on" : ""}" title="${esc(p.nombre)}">${esc(nombreChip(p, ps))}</button>`).join("");
}
function marcarChip(barra, i) {
  barra.querySelectorAll("[data-chip]").forEach((b) => b.classList.toggle("on", +b.dataset.chip === i));
  barra.querySelector(`[data-chip="${i}"]`)?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
}
function irABloque(hojaEl, barra, i, contenedor, { resaltar = false } = {}) {
  const bl = hojaEl.querySelector(`.h-bloque[data-parte="${i}"]`);
  if (!bl) return;
  hojaEl.querySelectorAll(".h-bloque.actual").forEach((b) => b !== bl && b.classList.remove("actual"));
  if (resaltar) bl.classList.add("actual");
  marcarChip(barra, i);
  contenedor._auto = Date.now();
  const top = bl.getBoundingClientRect().top - contenedor.getBoundingClientRect().top + contenedor.scrollTop - 10;
  contenedor.scrollTo({ top: Math.max(0, top), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
// Al desplazarse a mano, la barra marca la parte que está arriba
function espiarParte(hojaEl, barra, contenedor) {
  if (Date.now() - (contenedor._auto || 0) < 900 || barra.hidden) return;
  const tope = contenedor.getBoundingClientRect().top + 60;
  let act = -1;
  hojaEl.querySelectorAll(".h-bloque[data-parte]").forEach((b) => { if (+b.dataset.parte >= 0 && b.getBoundingClientRect().top <= tope) act = +b.dataset.parte; });
  if (act < 0) act = 0;
  barra.querySelectorAll("[data-chip]").forEach((b) => b.classList.toggle("vista", +b.dataset.chip === act));
}

// Hoja de una canción
let hoja = { id: null, semis: 0, acordes: true };
let fsHoja = leer("gda_fs_hoja", 1);
function abrirHoja(id) {
  // Si la persona guardó su tono para esta canción, la hoja se abre en ese tono
  const c0 = porId(id), suyo = perfil?.tonos?.[id];
  hoja = { id, semis: (c0?.tono && suyo && semisEntre(c0.tono, suyo)) || 0, acordes: veAcordes() && leer("gda_acordes", true) };
  pintarHoja();
  if (!$("dlgHoja").open) $("dlgHoja").showModal();
  ajustarAncho($("hojaCuerpo"));
}
function pintarHoja() {
  const c = porId(hoja.id);
  if (!c) return $("dlgHoja").close();
  $("hojaTitulo").textContent = c.titulo;
  $("hojaMeta").textContent = [c.artista, c.seccion, c.bpm ? c.bpm + " bpm" : ""].filter(Boolean).join(", ");
  $("hojaTono").textContent = (c.tono ? tonoTranspuesto(c.tono, hoja.semis, notacion) : (hoja.semis ? (hoja.semis > 0 ? "+" : "") + hoja.semis : "Tono")) + (capo && veAcordes() ? ` ·c${capo}` : "");
  $("hojaAcordes").setAttribute("aria-pressed", hoja.acordes);
  const mats = enlacesDe(c);
  $("hojaMaterial").hidden = !mats.length;
  $("hojaMaterial").textContent = mats.length ? `Material de ensayo (${mats.length})` : "Material de ensayo";
  $("hojaCuerpo").style.setProperty("--fs", fsHoja);
  $("hojaCuerpo").classList.toggle("sin-ac", !hoja.acordes || !tieneAcordes(c.letra));
  $("hojaCuerpo").innerHTML = notaHTML(c.id) + (c.notas ? `<p class="nota-m">${esc(c.notas)}</p>` : "") + hojaHTML(c.letra, { acordes: hoja.acordes, semis: hoja.semis - (veAcordes() ? capo : 0), tono: c.tono, notacion });
  $("hojaCapo").textContent = textoCapo();
  $("hojaNota").textContent = misNotas[c.id] ? "Editar mi nota" : "Mi nota";
  $("hojaMiTono").textContent = perfil?.tonos?.[c.id] ? `Mi tono: ${perfil.tonos[c.id]}` : "Mi tono";
  ajustarAncho($("hojaCuerpo"));
  $("hojaSala").innerHTML = ico("vivo") + (sala?.rol === "dir" ? "Tocar ahora" : "Tocar en vivo");
  $("hojaSala").hidden = !esDirector() || (!!sala && sala.rol !== "dir");
  $("hojaChips").innerHTML = chipsPartes(c.letra);
  $("hojaChips").hidden = !partesDe(c.letra).length;
}
$("hojaChips").addEventListener("click", (e) => { const b = e.target.closest("[data-chip]"); if (b) irABloque($("hojaCuerpo"), $("hojaChips"), +b.dataset.chip, $("hojaCuerpo")); });
$("hojaCuerpo").addEventListener("scroll", () => espiarParte($("hojaCuerpo"), $("hojaChips"), $("hojaCuerpo")), { passive: true });
$("dlgHoja").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.tr) { hoja.semis = (hoja.semis + +b.dataset.tr + 18) % 12 - 6; pintarHoja(); const c = porId(hoja.id); if (pad.on && $("esc").hidden && c?.tono) tocarPad(notaDeTono(c.tono, hoja.semis)); }
  if (b.dataset.fs) { fsHoja = Math.min(2, Math.max(0.6, fsHoja + b.dataset.fs * 0.1)); guardar("gda_fs_hoja", +fsHoja.toFixed(2)); pintarHoja(); }
  if (b.id === "hojaAcordes") { hoja.acordes = !hoja.acordes; guardar("gda_acordes", hoja.acordes); pintarHoja(); }
  if (b.id === "hojaEditar") { $("dlgHoja").close(); abrirEditorCancion(hoja.id); }
  if (b.id === "hojaBorrar") borrarCancion(hoja.id);
  if (b.id === "hojaSeparar") separarDelRepertorio(hoja.id);
  if (b.id === "hojaACadena") abrirACadena(hoja.id);
});
async function borrarCancion(id) {
  const c = porId(id);
  const usada = cadenas.filter((k) => (k.bloques || []).some((b) => b.id === id)).length;
  if (!await preguntar(`¿Borrar “${c.titulo}” del repertorio?${usada ? ` Está en ${usada} ${usada === 1 ? "cadena" : "cadenas"} y no se verá en ellas mientras esté en la papelera.` : ""} Podrás recuperarla desde la papelera durante 30 días.`)) return;
  try { $("dlgHoja").close(); await aPapelera("cancion", { ...c, letra: letrasConAcordes.get(id) ?? c.letra }, c.titulo); } catch (e) { fallo(e, "No se pudo borrar."); }
}

// Editor de canción
const formC = $("formCancion");
formC.seccion.innerHTML = SECCIONES.map((s) => `<option>${s}</option>`).join("");
formC.tono.innerHTML = `<option value="">Sin tono</option>` + TONOS.map((t) => `<option>${t}</option>`).join("");
let editandoCancion = null;
let cancionMarca = 0; // última edición que vio quien abrió el editor (para avisar de cambios de otros)
function abrirEditorCancion(id = null) {
  editandoCancion = id;
  formC.reset();
  const c = id ? porId(id) : null;
  cancionMarca = c?.actualizado?.seconds ?? 0;
  $("dlgCancionTit").textContent = c ? "Editar canción" : "Agregar canción";
  if (c) ["titulo", "artista", "seccion", "tono", "bpm", "letra", "youtube", "notas", "duracion"].forEach((k) => (formC[k].value = c[k] ?? ""));
  else if (filtro !== "Todas") formC.seccion.value = filtro;
  pintarEdEnlaces(c ? enlacesDe(c) : []);
  cambiarModo(c && tieneAcordes(c.letra) ? "visual" : "texto");
  previa();
  $("dlgCancion").showModal();
}
function previa() {
  const t = formC.letra.value;
  $("vistaPrevia").innerHTML = t.trim() ? `<p class="lbl">Así se verá:</p>` + hojaHTML(t, { tono: formC.tono.value }) : "";
}
formC.letra.addEventListener("input", () => { clearTimeout(previa.t); previa.t = setTimeout(previa, 250); });
formC.tono.addEventListener("change", previa);

// ---- Editor: insertar partes ----
document.querySelector(".ed-partes").addEventListener("click", (e) => {
  const b = e.target.closest("[data-ins]");
  if (!b) return;
  let nombre = b.dataset.ins;
  const ta = formC.letra;
  if (nombre === "VERSO") nombre += " " + ((ta.value.match(/^\s*(verso|estrofa)\s*\d*\s*:/gim) || []).length + 1);
  if (edModo === "visual") cambiarModo("texto");
  const pos = ta.selectionStart ?? ta.value.length, antes = ta.value.slice(0, pos), despues = ta.value.slice(ta.selectionEnd ?? pos);
  // Si el cursor está a mitad de un renglón, la parte empieza en el renglón siguiente
  const inicioLinea = antes.lastIndexOf("\n") + 1;
  const sep = !antes.trim() ? "" : antes.endsWith("\n\n") ? "" : antes.endsWith("\n") ? (antes.slice(inicioLinea).trim() ? "\n" : "\n") : "\n\n";
  const ins = `${sep}${nombre}:\n`;
  ta.value = antes + ins + despues.replace(/^\n/, "");
  const c = (antes + ins).length;
  ta.focus(); ta.setSelectionRange(c, c);
  previa();
});

// ---- Editor visual: tocar la sílaba para poner el acorde ----
let edModo = "texto", edSel = null;
function cambiarModo(m) {
  // En "Escribir" los acordes van siempre en su renglón, encima de la letra
  if (m === "texto") formC.letra.value = aEncima(formC.letra.value);
  edModo = m;
  document.querySelectorAll("[data-modo]").forEach((b) => b.setAttribute("aria-selected", b.dataset.modo === m));
  if (m === "visual") {
    const antes = formC.letra.value;
    formC.letra.value = aInline(antes);
    pintarVisual();
  }
  formC.letra.hidden = m === "visual";
  $("edVisual").hidden = m !== "visual";
  $("edAyuda").hidden = m === "visual";
}
document.querySelectorAll("[data-modo]").forEach((b) => (b.onclick = () => cambiarModo(b.dataset.modo)));
// Renglón con acordes en línea → [{ch, ac}] por letra visible
function trozos(linea) {
  const out = []; let pend = null;
  for (let i = 0; i < linea.length; i++) {
    if (linea[i] === "[") { const f = linea.indexOf("]", i); if (f > i) { pend = linea.slice(i + 1, f); i = f; continue; } }
    out.push({ ch: linea[i], ac: pend }); pend = null;
  }
  out.push({ ch: "", ac: pend }); // posición al final del renglón
  return out;
}
const unirTrozos = (ts) => ts.map((t) => (t.ac ? `[${t.ac}]` : "") + t.ch).join("").replace(/\s+$/, "");
function pintarVisual() {
  const lineas = formC.letra.value.split("\n");
  const cabs = lineas.filter((l) => esCabecera(l));
  const info = infoPartes(cabs);
  let nCab = 0;
  $("edVisual").innerHTML = lineas.map((l, li) => {
    if (!l.trim()) return `<div class="ev-vacio"></div>`;
    if (esCabecera(l)) { const inf = info[nCab++]; return `<div class="ev-cab" style="--pc:${inf.color}"><span class="h-ab">${esc(inf.abrev)}</span>${esc(l.replace(/:\s*$/, ""))}</div>`; }
    if (esLineaAcordes(l)) return `<button type="button" class="ev-solo" data-l="${li}">${esc(l.trim())}<small>Toca para cambiar</small></button>`;
    return `<div class="ev-linea">${trozos(l).map((t, vi) => `<span class="ev-ch${t.ac ? " con" : ""}${t.ch === "" ? " fin" : ""}" data-l="${li}" data-v="${vi}">${t.ac ? `<b class="ev-ac">${esc(t.ac)}</b>` : ""}${t.ch === " " ? "&nbsp;" : esc(t.ch) || "&nbsp;"}</span>`).join("")}</div>`;
  }).join("") || `<p class="hint">Primero pega la letra en “Escribir”.</p>`;
}
$("edVisual").addEventListener("click", async (e) => {
  const ch = e.target.closest(".ev-ch"), solo = e.target.closest(".ev-solo");
  if (solo) {
    const li = +solo.dataset.l, lineas = formC.letra.value.split("\n");
    const v = await pedirTexto("Acordes de este renglón (separados por espacios):", lineas[li].trim());
    if (v === null) return;
    lineas[li] = v.trim(); formC.letra.value = lineas.join("\n"); pintarVisual(); previa();
    return;
  }
  if (!ch) return;
  const li = +ch.dataset.l, vi = +ch.dataset.v;
  const ts = trozos(formC.letra.value.split("\n")[li]);
  edSel = { li, vi };
  const palabra = ts.slice(Math.max(0, vi - 6), vi + 8).map((t) => t.ch).join("");
  $("acordeDonde").textContent = `En: “…${palabra.trim()}…”`;
  $("acordeTit").textContent = ts[vi].ac ? `Cambiar ${ts[vi].ac}` : "Poner acorde";
  $("acordeQuitar").hidden = !ts[vi].ac;
  $("acordeOtro").value = "";
  // Sugerencias: acordes del tono + los que ya usa la canción
  const usados = [...new Set((formC.letra.value.match(/\[([^\]]+)\]/g) || []).map((x) => x.slice(1, -1)))];
  const sug = [...new Set([...usados, ...acordesDelTono(formC.tono.value || usados[0] || "C")])].slice(0, 20);
  $("acordeOpciones").innerHTML = sug.map((a) => `<button type="button" data-ac="${esc(a)}" class="${a === ts[vi].ac ? "on" : ""}">${esc(a)}</button>`).join("");
  $("dlgAcorde").showModal();
});
function ponerAcorde(ac) {
  if (!edSel) return;
  const lineas = formC.letra.value.split("\n");
  const ts = trozos(lineas[edSel.li]);
  ts[edSel.vi].ac = ac || null;
  lineas[edSel.li] = unirTrozos(ts);
  formC.letra.value = lineas.join("\n");
  $("dlgAcorde").close();
  pintarVisual(); previa();
}
$("acordeOpciones").addEventListener("click", (e) => { const b = e.target.closest("[data-ac]"); if (b) ponerAcorde(b.dataset.ac); });
$("acordeOk").onclick = () => { const v = $("acordeOtro").value.trim(); if (!v) return; if (!esAcorde(v)) return aviso("Ese acorde no se reconoce. Ejemplos: C, F#m, Bb7, G/B, Sol"); ponerAcorde(v); };
$("acordeOtro").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("acordeOk").click(); } });
$("acordeQuitar").onclick = () => ponerAcorde(null);
$("btnNuevaCancion").onclick = () => abrirEditorCancion();
formC.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = formC;
  const datos = {
    titulo: f.titulo.value.trim(), artista: f.artista.value.trim(), seccion: f.seccion.value, tono: f.tono.value,
    bpm: f.bpm.value ? +f.bpm.value : null, letra: aEncima(f.letra.value).replace(/\s+$/, ""),
    ...(() => { const en = leerEdEnlaces(); return { enlaces: en, youtube: en[0]?.url || "" }; })(),
    duracion: f.duracion.value ? Math.min(60, Math.max(0, +f.duracion.value)) : null,
    notas: f.notas.value.trim(), actualizado: serverTimestamp()
  };
  try {
    if (editandoCancion) {
      const ahora = await getDoc(doc(db, "canciones", editandoCancion));
      if (ahora.exists() && (ahora.data().actualizado?.seconds ?? 0) !== cancionMarca) {
        const seguir = await preguntar("Alguien cambió esta canción mientras la editabas. Si guardas, se pierden sus cambios.", { titulo: "Cambios de otra persona", si: "Guardar mi versión", peligro: true });
        if (!seguir) return;
      }
    }
    const b = writeBatch(db);
    if (editandoCancion) escribirCancion(b, doc(db, "canciones", editandoCancion), datos);
    else escribirCancion(b, doc(collection(db, "canciones")), { ...datos, autor: perfil.nombre, uid: user.uid, creado: serverTimestamp() }, true);
    await b.commit();
    $("dlgCancion").close();
    aviso(editandoCancion ? "Cambios guardados" : "Canción agregada al repertorio");
  } catch (err) { fallo(err); }
});

// ---------- Importar canciones desde PDF o TXT ----------
let importadas = [];
$("btnImportar").onclick = () => $("archivoImportar").click();
$("impOtro").onclick = () => $("archivoImportar").click();
$("archivoImportar").addEventListener("change", async (e) => {
  const archivos = [...e.target.files];
  e.target.value = "";
  if (!archivos.length) return;
  if (!$("dlgImportar").open) { importadas = []; $("impLista").innerHTML = ""; $("dlgImportar").showModal(); }
  const { lineasDePdf, lineasDeTexto, separarCanciones, quitarRepetidos, vocabulario, corregirCancion, sugerirCortes } = await import("./importar.js");
  for (const f of archivos) {
    $("impEstado").textContent = `Leyendo ${f.name}…`;
    try {
      const esPdf = /\.pdf$/i.test(f.name) || f.type === "application/pdf";
      let lineas = esPdf ? await lineasDePdf(new Uint8Array(await f.arrayBuffer())) : lineasDeTexto(await f.text());
      const limpio = quitarRepetidos(lineas); lineas = limpio.lineas;
      const nuevas = separarCanciones(lineas, { secciones: SECCIONES, esAcordes: esLineaAcordes, nombreArchivo: f.name, seccionPorDefecto: filtro !== "Todas" ? filtro : "Alabanzas" });
      if (!nuevas.length) aviso(`No encontré texto en ${f.name}. Si es una foto escaneada, no se puede leer.`);
      // Vocabulario del mismo archivo: una palabra que aparece entera varias veces ayuda a reconocerla partida
      const vocab = vocabulario(nuevas.map((c) => c.letra));
      for (const c0 of nuevas) {
        const c = corregirCancion(c0, vocab, TONOS);
        if (limpio.quitadas && c0 === nuevas[0]) c.correcciones.push(`Se quitaron ${limpio.quitadas} encabezados o pies de página repetidos del archivo`);
        if (!SECCIONES.includes(c.seccion)) c.seccion = "Alabanzas";
        const existente = canciones.find((x) => norm(x.titulo) === norm(c.titulo));
        const repetidaAqui = importadas.some((x) => norm(x.titulo) === norm(c.titulo));
        importadas.push({ ...c, sugerirSeparar: sugerirCortes(c.letra).length > 0, original: c0.letra, archivo: f.name, existenteId: existente?.id || null, repetida: !!existente || repetidaAqui,
          accion: existente ? "omitir" : repetidaAqui ? "omitir" : "nueva", incluir: !existente && !repetidaAqui });
      }
    } catch (err) {
      console.error(err);
      aviso(`No se pudo leer ${f.name}. ${navigator.onLine ? "" : "Hace falta internet la primera vez."}`);
    }
  }
  pintarImportadas();
});
function pintarImportadas() {
  const n = importadas.filter((c) => c.incluir).length;
  const rep = importadas.filter((c) => c.repetida).length;
  $("impEstado").textContent = importadas.length
    ? `Encontré ${importadas.length} ${importadas.length === 1 ? "canción" : "canciones"} y corregí ${importadas.filter((c) => c.correcciones?.length).length}${rep ? `; ${rep} ya ${rep === 1 ? "existe" : "existen"} y no se guardan si no eliges otra cosa` : ""}. Revisa antes de guardar.`
    : "No encontré canciones en el archivo.";
  $("impHerram").hidden = !importadas.length;
  $("impTodas").checked = importadas.length > 0 && n === importadas.length;
  $("impSecTodas").innerHTML = `<option value="">Dejar como están</option>` + SECCIONES.map((s) => `<option>${s}</option>`).join("");
  $("impLista").innerHTML = importadas.map((c, i) => `
    <div class="imp-item ${c.incluir ? "" : "fuera"}" data-sec="${esc(c.seccion)}" data-imp="${i}">
      <div class="imp-fila">
        <input type="checkbox" data-campo="incluir" ${c.incluir ? "checked" : ""} aria-label="Importar ${esc(c.titulo)}">
        <input class="imp-tit" data-campo="titulo" value="${esc(c.titulo)}" maxlength="80" aria-label="Título">
      </div>
      <div class="imp-fila2">
        <select data-campo="seccion" aria-label="Sección">${SECCIONES.map((s) => `<option ${s === c.seccion ? "selected" : ""}>${s}</option>`).join("")}</select>
        <select data-campo="tono" aria-label="Tono"><option value="">Sin tono</option>${TONOS.map((t) => `<option ${t === c.tono ? "selected" : ""}>${t}</option>`).join("")}</select>
        <span class="meta">${tieneAcordes(c.letra) ? "Con acordes" : "Solo letra"} · ${c.letra.split("\n").length} renglones</span>
      </div>
      ${c.repetida ? `<div class="imp-dup-fila"><span class="imp-dup">${c.existenteId ? "Ya está en el repertorio" : "Repetida en estos archivos"}</span>
        <select data-campo="accion" aria-label="Qué hacer con la repetida">
          <option value="omitir" ${c.accion === "omitir" ? "selected" : ""}>No guardar</option>
          ${c.existenteId ? `<option value="reemplazar" ${c.accion === "reemplazar" ? "selected" : ""}>Reemplazar la que existe</option>` : ""}
          <option value="nueva" ${c.accion === "nueva" ? "selected" : ""}>Guardar como otra canción</option>
        </select></div>` : ""}
      ${c.correcciones?.length ? `<ul class="imp-corr">${c.correcciones.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
      <details><summary>Ver y corregir la letra</summary>
        <div class="imp-ver hoja" data-prev="${i}">${hojaHTML(c.letra, { acordes: true, tono: c.tono, notacion })}</div>
        <textarea data-campo="letra" rows="10" spellcheck="false">${esc(c.letra)}</textarea>
        ${c.original && c.original !== c.letra ? `<button type="button" class="link" data-orig="${i}">Usar el texto original del PDF (sin corregir)</button>` : ""}
      </details>
      <button type="button" class="link imp-separar" data-separar="${i}">${c.sugerirSeparar ? "Parece que aquí hay varias canciones juntas: separarlas" : "¿Trae varias canciones? Separarlas"}</button>
    </div>`).join("");
  $("impGuardar").disabled = !n;
  $("impGuardar").textContent = n ? `Guardar ${n} ${n === 1 ? "canción" : "canciones"}` : "Guardar canciones";
}
$("impLista").addEventListener("input", (e) => {
  const el = e.target, i = el.closest("[data-imp]")?.dataset.imp, k = el.dataset.campo;
  if (i === undefined || !k) return;
  importadas[i][k] = el.type === "checkbox" ? el.checked : el.value;
  if (k === "accion") importadas[i].incluir = el.value !== "omitir";
  if (k === "incluir" && importadas[i].repetida) importadas[i].accion = el.checked ? (importadas[i].existenteId ? "reemplazar" : "nueva") : "omitir";
  if (k === "letra") { const v = $("impLista").querySelector(`[data-prev="${i}"]`); if (v) v.innerHTML = hojaHTML(el.value, { acordes: true, tono: importadas[i].tono, notacion }); return; }
  if (k === "incluir" || k === "seccion" || k === "accion") pintarImportadas();
});
$("impLista").addEventListener("click", (e) => {
  const s = e.target.closest("[data-separar]");
  if (s) {
    const i = +s.dataset.separar, c = importadas[i];
    abrirSeparar({ letra: c.letra, titulo: c.titulo, tono: c.tono, alListo: async (piezas) => {
      const nuevas = piezas.map((p) => {
        const existente = canciones.find((x) => norm(x.titulo) === norm(p.titulo));
        const repetidaAqui = importadas.some((x, j) => j !== i && norm(x.titulo) === norm(p.titulo));
        return { ...c, titulo: p.titulo, tono: p.tono || "", letra: p.letra, original: p.letra, sugerirSeparar: false,
          correcciones: [`Separada de “${c.titulo}”`], existenteId: existente?.id || null, repetida: !!existente || repetidaAqui,
          accion: existente || repetidaAqui ? "omitir" : "nueva", incluir: !existente && !repetidaAqui };
      });
      importadas.splice(i, 1, ...nuevas);
      pintarImportadas();
      aviso(`Quedaron ${nuevas.length} canciones separadas`);
    } });
    return;
  }
  const b = e.target.closest("[data-orig]"); if (!b) return;
  const c = importadas[+b.dataset.orig]; c.letra = c.original; c.correcciones = ["Se usa el texto original del PDF"]; pintarImportadas();
});
$("impTodas").addEventListener("change", (e) => { importadas.forEach((c) => (c.incluir = e.target.checked)); pintarImportadas(); });
$("impSecTodas").addEventListener("change", (e) => { if (e.target.value) { importadas.forEach((c) => (c.seccion = e.target.value)); pintarImportadas(); } });
$("impGuardar").onclick = async () => {
  const lista = importadas.filter((c) => c.incluir && c.accion !== "omitir" && c.titulo.trim() && c.letra.trim());
  if (!lista.length) return;
  const reemplazos = lista.filter((c) => c.accion === "reemplazar" && c.existenteId);
  if (reemplazos.length && !await preguntar(`Se reemplazará la letra de ${reemplazos.length} ${reemplazos.length === 1 ? "canción que ya existe" : "canciones que ya existen"}. La versión anterior queda en la papelera 30 días. ¿Continuar?`)) return;
  const btn = $("impGuardar");
  btn.disabled = true; btn.textContent = "Guardando…";
  try {
    for (let i = 0; i < lista.length; i += 200) {
      const b = writeBatch(db);
      for (const c of lista.slice(i, i + 200)) {
        if (c.accion === "reemplazar" && c.existenteId) {
          const viejo = porId(c.existenteId);
          if (viejo) { const { id, ...datos } = { ...viejo, letra: letrasConAcordes.get(viejo.id) ?? viejo.letra }; b.set(doc(db, "papelera", `cancion_${viejo.id}`), { tipo: "cancion", ref: viejo.id, titulo: `${viejo.titulo} (antes de importar)`, datos: JSON.parse(JSON.stringify(datos)), por: perfil?.nombre || "", fecha: hoyISO(), creado: serverTimestamp() }); }
          escribirCancion(b, doc(db, "canciones", c.existenteId), { titulo: c.titulo.trim(), seccion: c.seccion, tono: c.tono || "", letra: c.letra.replace(/\s+$/, ""), importadaDe: c.archivo, actualizado: serverTimestamp() });
          continue;
        }
        escribirCancion(b, doc(collection(db, "canciones")), {
          titulo: c.titulo.trim(), artista: "", seccion: c.seccion, tono: c.tono || "", bpm: null,
          letra: c.letra.replace(/\s+$/, ""), youtube: "", notas: "", autor: perfil.nombre, uid: user.uid,
          importadaDe: c.archivo, creado: serverTimestamp(), actualizado: serverTimestamp()
        }, true);
      }
      await b.commit();
    }
    $("dlgImportar").close();
    const nRem = lista.filter((c) => c.accion === "reemplazar" && c.existenteId).length;
    aviso(`${lista.length - nRem} ${lista.length - nRem === 1 ? "canción nueva" : "canciones nuevas"}${nRem ? ` y ${nRem} ${nRem === 1 ? "reemplazada" : "reemplazadas"}` : ""} en el repertorio`);
    importadas = [];
  } catch (err) { fallo(err); }
  finally { btn.disabled = false; pintarImportadas(); }
};

// ---------- Separar un texto que trae varias canciones juntas ----------
// Sirve en el repertorio (una canción que en realidad son varias), al importar un PDF y, por lo tanto, en las cadenas.
let sep = null; // { lineas, cortes:Set, titulos:Map(inicio→título), tonos:Map, base, alListo }
async function abrirSeparar({ letra, titulo = "", tono = "", cadenasN = 0, alListo }) {
  const { sugerirCortes } = await import("./importar.js");
  const lineas = String(letra || "").split("\n");
  sep = { lineas, cortes: new Set(sugerirCortes(letra)), titulos: new Map(), tonos: new Map(), base: { titulo, tono }, alListo };
  $("sepCadenasL").hidden = !cadenasN;
  $("sepCadenas").checked = true;
  $("sepCadenasTxt").textContent = `Poner también las canciones nuevas, en orden, en ${cadenasN === 1 ? "la cadena" : `las ${cadenasN} cadenas`} donde está`;
  pintarSeparar();
  $("dlgSeparar").showModal();
  const primero = $("sepLineas").querySelector(".sep-l.corte");
  if (primero) setTimeout(() => primero.scrollIntoView({ block: "center" }), 60);
}
async function piezasSeparar() {
  const { trocearCancion } = await import("./importar.js");
  const piezas = trocearCancion(sep.lineas.join("\n"), [...sep.cortes], TONOS);
  piezas.forEach((p, n) => {
    if (sep.titulos.has(p.inicio)) p.titulo = sep.titulos.get(p.inicio);
    else if (!p.titulo) p.titulo = n === 0 ? sep.base.titulo || "Canción 1" : `Canción ${n + 1}`;
    if (sep.tonos.has(p.inicio)) p.tono = sep.tonos.get(p.inicio);
    else if (!p.tono && n === 0) p.tono = sep.base.tono || "";
  });
  return piezas;
}
async function pintarSeparar() {
  const primera = sep.lineas.findIndex((l) => l.trim());
  const piezas = await piezasSeparar();
  const porInicio = new Map(piezas.map((p, n) => [p.inicio, n]));
  $("sepLineas").innerHTML = sep.lineas.map((l, i) => {
    if (!l.trim()) return `<div class="sep-vacio"></div>`;
    const corte = sep.cortes.has(i), n = porInicio.get(i);
    const marca = i === primera ? `<div class="sep-marca">Canción 1</div>` : corte ? `<div class="sep-marca">Canción ${(n ?? 0) + 1}</div>` : "";
    return `${marca}<button type="button" role="listitem" class="sep-l${esLineaAcordes(l) ? " ac" : ""}${corte ? " corte" : ""}" data-sep="${i}" ${i === primera ? "disabled" : ""} aria-pressed="${corte}">${esc(l) || "&nbsp;"}</button>`;
  }).join("");
  $("sepCuantas").textContent = piezas.length > 1 ? `Quedarán ${piezas.length} canciones` : "Marca dónde empieza la segunda canción";
  $("sepResultado").innerHTML = piezas.map((p, n) => `
    <div class="sep-pieza" data-ini="${p.inicio}">
      <span class="sep-n">${n + 1}</span>
      <input data-sep-tit value="${esc(p.titulo)}" maxlength="80" aria-label="Título de la canción ${n + 1}">
      <select data-sep-tono aria-label="Tono de la canción ${n + 1}"><option value="">Sin tono</option>${TONOS.map((x) => `<option ${x === p.tono ? "selected" : ""}>${x}</option>`).join("")}</select>
      <small class="meta">${p.letra.split("\n").filter((x) => x.trim()).length} renglones</small>
    </div>`).join("");
  $("sepOk").disabled = piezas.length < 2;
  $("sepOk").textContent = piezas.length > 1 ? `Separar en ${piezas.length}` : "Separar";
}
$("sepLineas").addEventListener("click", (e) => {
  const b = e.target.closest("[data-sep]"); if (!b || b.disabled) return;
  const i = +b.dataset.sep;
  sep.cortes.has(i) ? sep.cortes.delete(i) : sep.cortes.add(i);
  const y = b.getBoundingClientRect().top;
  pintarSeparar().then(() => { const nb = $("sepLineas").querySelector(`[data-sep="${i}"]`); if (nb) $("sepLineas").scrollTop += nb.getBoundingClientRect().top - y; });
});
$("sepResultado").addEventListener("input", (e) => {
  const ini = +e.target.closest("[data-ini]")?.dataset.ini;
  if (e.target.matches("[data-sep-tit]")) sep.titulos.set(ini, e.target.value);
  if (e.target.matches("[data-sep-tono]")) sep.tonos.set(ini, e.target.value);
});
$("formSeparar").addEventListener("submit", async (e) => {
  e.preventDefault();
  const piezas = (await piezasSeparar()).map((p) => ({ ...p, titulo: p.titulo.trim() || "Sin título" }));
  if (piezas.length < 2) return;
  const btn = $("sepOk"); btn.disabled = true;
  try { await sep.alListo(piezas, { enCadenas: !$("sepCadenasL").hidden && $("sepCadenas").checked }); $("dlgSeparar").close(); }
  catch (err) { fallo(err); }
  finally { btn.disabled = false; }
});

// ---------- Preguntas dentro de la app ----------
// No se usan confirm() ni prompt() del navegador: los navegadores dentro de otras apps
// (WhatsApp, Facebook, el de la app de Claude) los bloquean y la acción no se hacía.
function preguntar(texto, { si = "Sí", no = "Cancelar", peligro = false, titulo = "" } = {}) {
  return new Promise((ok) => {
    const d = $("dlgPreguntar");
    $("pregTit").textContent = titulo; $("pregTit").hidden = !titulo;
    $("pregTxt").textContent = texto;
    $("pregCampo").hidden = true;
    const bSi = $("pregSi"), bNo = $("pregNo");
    bSi.textContent = si; bNo.textContent = no;
    bSi.className = peligro ? "peligro" : "principal";
    const fin = (v) => { d.removeEventListener("cancel", alCancelar); bSi.onclick = bNo.onclick = null; if (d.open) d.close(); ok(v); };
    const alCancelar = (e) => { e.preventDefault(); fin(false); };
    d.addEventListener("cancel", alCancelar);
    bSi.onclick = () => fin(true); bNo.onclick = () => fin(false);
    d.showModal(); bNo.focus();
  });
}
function pedirTexto(texto, valor = "", { si = "Guardar", titulo = "" } = {}) {
  return new Promise((ok) => {
    const d = $("dlgPreguntar"), campo = $("pregCampo");
    $("pregTit").textContent = titulo; $("pregTit").hidden = !titulo;
    $("pregTxt").textContent = texto;
    campo.hidden = false; campo.value = valor;
    const bSi = $("pregSi"), bNo = $("pregNo");
    bSi.textContent = si; bNo.textContent = "Cancelar"; bSi.className = "principal";
    const fin = (v) => { d.removeEventListener("cancel", alCancelar); campo.onkeydown = bSi.onclick = bNo.onclick = null; if (d.open) d.close(); ok(v); };
    const alCancelar = (e) => { e.preventDefault(); fin(null); };
    d.addEventListener("cancel", alCancelar);
    bSi.onclick = () => fin(campo.value); bNo.onclick = () => fin(null);
    campo.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); fin(campo.value); } };
    d.showModal(); campo.focus(); campo.select();
  });
}

// ---------- Nuevas formas de agregar canciones ----------
// Abre el editor con datos ya llenos (desde YouTube, una página o una petición)
function abrirEditorConDatos({ titulo = "", artista = "", tono = "", letra = "", enlaces = [], notas = "" }) {
  abrirEditorCancion();
  formC.titulo.value = titulo; formC.artista.value = artista; formC.notas.value = notas;
  if (TONOS.includes(tono)) formC.tono.value = tono;
  formC.letra.value = letra;
  pintarEdEnlaces(enlaces);
  cambiarModo("texto"); previa();
}
const busquedaAcordes = (q) => ({
  lacuerda: `https://acordes.lacuerda.net/busca.php?exp=${encodeURIComponent(q)}`,
  cifra: `https://www.cifraclub.com/?q=${encodeURIComponent(q)}`,
  google: `https://www.google.com/search?q=${encodeURIComponent(q + " letra y acordes")}`
});
// Desde YouTube: título y artista con oEmbed (YouTube lo permite desde el navegador)
let ytDatos = null;
function abrirYoutube(url = "") {
  $("formYoutube").reset(); ytDatos = null;
  $("ytFicha").hidden = $("ytBuscar").hidden = true; $("ytOk").disabled = true;
  $("ytEstado").textContent = "Pega el enlace y la app saca el título y el artista. El video queda guardado en la canción para ensayar.";
  $("dlgYoutube").showModal();
  if (url) { $("ytUrl").value = url; leerYoutube(); } else setTimeout(() => $("ytUrl").focus(), 50);
}
async function leerYoutube() {
  const url = $("ytUrl").value.trim(), id = idYoutube(url);
  if (!id) { if (url) $("ytEstado").textContent = "Ese no parece un enlace de YouTube."; return; }
  if (ytDatos?.id === id) return;
  $("ytEstado").textContent = "Buscando el video…";
  const limpio = `https://www.youtube.com/watch?v=${id}`;
  let d = null;
  for (const u of [`https://www.youtube.com/oembed?url=${encodeURIComponent(limpio)}&format=json`, `https://noembed.com/embed?url=${encodeURIComponent(limpio)}`]) {
    try { const r = await fetch(u); if (r.ok) { d = await r.json(); if (d?.title) break; } } catch {}
  }
  const { tituloDeVideo } = await import("./importar.js");
  let titulo = tituloDeVideo(d?.title || ""), artista = String(d?.author_name || "").replace(/\s*-\s*topic$/i, "").replace(/vevo$/i, "").replace(/\b(oficial|official|music|m[uú]sica)\b/gi, "").trim();
  const partes = titulo.split(/\s+[-–]\s+/);
  if (partes.length >= 2) { artista = partes[0].trim(); titulo = partes.slice(1).join(" - ").trim(); }
  ytDatos = { id, url: limpio };
  $("ytMini").src = `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
  $("ytTitulo").value = titulo; $("ytArtista").value = artista;
  $("ytFicha").hidden = $("ytBuscar").hidden = false; $("ytOk").disabled = false;
  $("ytEstado").textContent = d ? (canciones.some((c) => norm(c.titulo) === norm(titulo)) ? `Ojo: ya tienes una canción llamada “${titulo}”.` : "Revisa el título y el artista.") : "No pude leer el título (revisa tu conexión). Escríbelo tú.";
  pintarBusqueda();
}
function pintarBusqueda() {
  const q = [$("ytTitulo").value, $("ytArtista").value].filter(Boolean).join(" ");
  const b = busquedaAcordes(q);
  $("ytLaCuerda").href = b.lacuerda; $("ytCifra").href = b.cifra; $("ytGoogle").href = b.google;
}
$("ytUrl").addEventListener("input", () => { clearTimeout(leerYoutube.t); leerYoutube.t = setTimeout(leerYoutube, 350); });
$("ytTitulo").addEventListener("input", pintarBusqueda); $("ytArtista").addEventListener("input", pintarBusqueda);
$("formYoutube").addEventListener("submit", async (e) => {
  e.preventDefault(); if (!ytDatos) return;
  const { limpiarPegado } = await import("./importar.js");
  const pegado = $("ytLetra").value.trim() ? limpiarPegado($("ytLetra").value, TONOS) : null;
  $("dlgYoutube").close();
  abrirEditorConDatos({ titulo: $("ytTitulo").value.trim() || pegado?.titulo || "", artista: $("ytArtista").value.trim() || pegado?.artista || "", tono: pegado?.tono || "", letra: pegado?.letra || "", enlaces: [{ tipo: "original", url: ytDatos.url }] });
});
$("btnYoutube").onclick = () => abrirYoutube();
// Pegar de una página
function abrirPegar(texto = "") { $("pegarTexto").value = texto; $("dlgPegar").showModal(); if (!texto) setTimeout(() => $("pegarTexto").focus(), 50); }
$("btnPegar").onclick = () => abrirPegar();
$("formPegar").addEventListener("submit", async (e) => {
  e.preventDefault();
  const txt = $("pegarTexto").value; if (!txt.trim()) return;
  const { limpiarPegado } = await import("./importar.js");
  const r = limpiarPegado(txt, TONOS);
  $("dlgPegar").close();
  abrirEditorConDatos(r);
  if (r.quitadas) aviso(`Quité ${r.quitadas} ${r.quitadas === 1 ? "renglón" : "renglones"} de publicidad o botones de la página. Revisa antes de guardar.`);
});
// Compartir a la app desde otra app (YouTube, el navegador…): manifest "share_target"
function revisarCompartido() {
  const q = new URLSearchParams(location.search);
  if (!q.has("compartir")) return;
  history.replaceState(null, "", location.pathname);
  if (!esDirector()) return aviso("Solo el administrador puede agregar canciones.");
  const todo = [q.get("url"), q.get("text"), q.get("title")].filter(Boolean).join("\n");
  const yt = (todo.match(/https?:\/\/\S*(youtu\.be|youtube\.com)\S*/) || [])[0];
  ir("canciones");
  if (yt) abrirYoutube(yt); else abrirPegar(q.get("text") || "");
}

// ---------- Canciones que pide la congregación ----------
let pedidas = [];
const enlacePedir = () => ministerio?.pedidos?.token ? `${location.origin}${location.pathname.replace(/[^/]*$/, "")}pedir.html?t=${ministerio.pedidos.token}` : "";
function pintarPedidas() {
  const n = pedidas.length;
  $("pedidasN").hidden = !n; $("pedidasN").textContent = n;
  $("btnPedidas").textContent = n ? `Canciones pedidas (${n})` : "Canciones pedidas";
  if (!$("dlgPedidas").open) return;
  const p = ministerio?.pedidos;
  $("pedEnlace").innerHTML = p?.token
    ? `<p class="hint">Comparte este enlace con la congregación o los jóvenes. Cualquiera puede pedir una canción sin entrar a la app; solo tú ves los pedidos.</p>
       <div class="ped-link"><input readonly value="${esc(enlacePedir())}" aria-label="Enlace para pedir canciones"><button type="button" id="pedCompartir" class="principal chico">Compartir</button></div>
       <div class="fila-izq"><button type="button" id="pedActivo" class="chico">${p.activo ? "Pausar pedidos" : "Reanudar pedidos"}</button><button type="button" id="pedNuevo" class="chico suave">Cambiar enlace</button></div>
       ${p.activo ? "" : `<p class="meta">Los pedidos están en pausa: el enlace no acepta nuevos.</p>`}`
    : `<p class="hint">Crea un enlace para que la congregación o los jóvenes te pidan canciones sin entrar a la app.</p><button type="button" id="pedNuevo" class="principal">Crear enlace para pedir canciones</button>`;
  $("pedLista").innerHTML = pedidas.length ? pedidas.map((x) => `<div class="ped" data-ped="${x.id}">
      <div><strong>${esc(x.titulo)}</strong>${x.artista ? ` <span class="meta">· ${esc(x.artista)}</span>` : ""}
      <p class="meta">${x.nombre ? `Pidió: ${esc(x.nombre)}` : "Sin nombre"}${x.creado?.seconds ? `, ${esc(fechaLarga(new Date(x.creado.seconds * 1000).toISOString().slice(0, 10)))}` : ""}</p>
      ${x.comentario ? `<p class="ped-com">“${esc(x.comentario)}”</p>` : ""}
      ${idYoutube(x.enlace) ? `<a href="${esc(x.enlace)}" target="_blank" rel="noopener" class="link">Ver el video</a>` : ""}
      ${canciones.some((c) => norm(c.titulo) === norm(x.titulo)) ? `<p class="meta ya">Ya está en el repertorio</p>` : ""}</div>
      <div class="ped-acc"><button class="chico principal" data-ped-ok="${x.id}">Agregar</button><button class="chico suave" data-ped-no="${x.id}">Descartar</button></div></div>`).join("")
    : `<div class="vacio">No hay canciones pedidas por ahora.</div>`;
}
$("btnPedidas").onclick = () => { $("dlgPedidas").showModal(); pintarPedidas(); };
async function guardarPedidos(cambios) {
  const pedidos = { ...(ministerio?.pedidos || {}), ...cambios };
  await updateDoc(doc(db, "config", "ministerio"), { pedidos });
  ministerio = { ...ministerio, pedidos }; pintarPedidas();
}
$("dlgPedidas").addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  try {
    if (b.id === "pedNuevo") {
      if (ministerio?.pedidos?.token && !await preguntar("El enlace anterior dejará de funcionar. ¿Crear uno nuevo?")) return;
      const tk = Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => x.toString(16).padStart(2, "0")).join("");
      await guardarPedidos({ token: tk, activo: true });
    }
    if (b.id === "pedActivo") await guardarPedidos({ activo: !ministerio?.pedidos?.activo });
    if (b.id === "pedCompartir") {
      const txt = `Pide una canción para la alabanza de ${ministerio?.nombre || "nuestra iglesia"}:`;
      if (navigator.share) await navigator.share({ title: "Pedir una canción", text: txt, url: enlacePedir() }).catch(() => {});
      else { await navigator.clipboard.writeText(`${txt} ${enlacePedir()}`); aviso("Enlace copiado"); }
    }
    const ok = b.dataset.pedOk, no = b.dataset.pedNo;
    if (no) { await deleteDoc(doc(db, "peticiones", no)); aviso("Pedido descartado"); }
    if (ok) {
      const x = pedidas.find((p) => p.id === ok); if (!x) return;
      $("dlgPedidas").close();
      abrirEditorConDatos({ titulo: x.titulo, artista: x.artista || "", enlaces: idYoutube(x.enlace) ? [{ tipo: "original", url: x.enlace }] : [], notas: x.nombre ? `Pedida por ${x.nombre}` : "" });
      deleteDoc(doc(db, "peticiones", ok)).catch(() => {});
    }
  } catch (err) { fallo(err); }
});

// Desde el repertorio: la primera parte se queda en la misma canción (así no se pierde de las cadenas ni del historial)
function separarDelRepertorio(id) {
  const c = porId(id); if (!c) return;
  const letra = letrasConAcordes.get(id) ?? c.letra;
  const enCads = cadenas.filter((k) => (k.bloques || []).some((b) => b.t === "c" && b.id === id));
  $("dlgHoja").close();
  abrirSeparar({ letra, titulo: c.titulo, tono: c.tono, cadenasN: enCads.length, alListo: async (piezas, { enCadenas }) => {
    const b = writeBatch(db);
    const { id: _i, ...datosViejos } = { ...c, letra };
    b.set(doc(db, "papelera", `cancion_${id}`), { tipo: "cancion", ref: id, titulo: `${c.titulo} (antes de separar)`, datos: JSON.parse(JSON.stringify(datosViejos)), por: perfil?.nombre || "", fecha: hoyISO(), creado: serverTimestamp() });
    const [p0, ...resto] = piezas;
    escribirCancion(b, doc(db, "canciones", id), { titulo: p0.titulo, tono: p0.tono || "", letra: p0.letra, actualizado: serverTimestamp() });
    const nuevos = resto.map((p) => {
      const ref = doc(collection(db, "canciones"));
      escribirCancion(b, ref, { titulo: p.titulo, artista: "", seccion: c.seccion, tono: p.tono || "", bpm: null, letra: p.letra, youtube: "", notas: "",
        autor: perfil.nombre, uid: user.uid, separadaDe: id, creado: serverTimestamp(), actualizado: serverTimestamp() }, true);
      return ref.id;
    });
    await b.commit();
    if (enCadenas) for (const k of enCads) {
      const blq = structuredClone(k.bloques || []).map((x) => (x.k ? { ...x, letra: letraBloque(x, k.id) } : x))
        .flatMap((x) => x.t === "c" && x.id === id ? [x, ...nuevos.map((n) => ({ t: "c", id: n }))] : [x]);
      await guardarCadena(k.id, { bloques: blq });
      if (k.publica?.token) actualizarPublica(k.id, blq, k.nombre, k.publica).catch(() => {});
    }
    aviso(`Se separó en ${piezas.length} canciones: ${piezas.map((p) => p.titulo).join(", ")}${enCadenas && enCads.length ? `. ${enCads.length === 1 ? "La cadena se actualizó" : "Las cadenas se actualizaron"}.` : ""}`);
  } });
}

// Agregar una canción a una cadena (desde la hoja)
let cancionParaCadena = null;
function abrirACadena(id) {
  cancionParaCadena = id;
  $("aCadenaLista").innerHTML = `<button class="fila-cad nueva" data-ac="__nueva">Nueva cadena con esta canción</button>` +
    cadenas.map((k) => `<button class="fila-cad" data-ac="${k.id}"><strong>${esc(k.nombre || "Sin nombre")}</strong><span class="meta">${contarCanciones(k)} canciones</span></button>`).join("");
  $("dlgACadena").showModal();
}
$("aCadenaLista").addEventListener("click", async (e) => {
  const id = e.target.closest("[data-ac]")?.dataset.ac;
  if (!id) return;
  const bloque = { t: "c", id: cancionParaCadena };
  try {
    if (id === "__nueva") {
      const r = await addDoc(collection(db, "cadenas"), nuevaCadena({ bloques: [bloque] }));
      cadenaAbierta = r.id;
    } else {
      const k = cadenaPorId(id);
      await updateDoc(doc(db, "cadenas", id), { bloques: [...(k.bloques || []), bloque], actualizado: serverTimestamp() });
      cadenaAbierta = id;
    }
    $("dlgACadena").close(); $("dlgHoja").close();
    ir("cadenas");
    aviso("Agregada a la cadena");
  } catch (err) { fallo(err); }
});

// ---------- Cadenas ----------
const ETQ = {
  i: ["Intro", "Ej: C – G – Am – F (acordes de la intro)"],
  p: ["Puente", "Ej: Cm – G – Ab, sube un tono"],
  s: ["Solo", "Ej: Solo de guitarra, Em – C – D"]
};
const COLORES = {
  morado: ["Morado", "#6b3fa0"], azul: ["Azul", "#1f5fbf"], verde: ["Verde", "#1e8a5a"],
  amarillo: ["Amarillo", "#c99a06"], naranja: ["Naranja", "#d9701a"], rojo: ["Rojo", "#c0392b"],
  rosa: ["Rosa", "#c2377a"], negro: ["Negro", "#222222"]
};
const DEFC = { e: "morado", i: "naranja", p: "verde", s: "rosa", r: "amarillo", m: "azul" };
// Momentos del culto que no son canciones, con su tiempo
const MOMENTOS = ["Bienvenida", "Oración", "Lectura de la Palabra", "Anuncios", "Ofrenda", "Predicación", "Santa cena", "Testimonios", "Llamado", "Despedida"];
const MIN_POR_CANCION = 5; // si la canción no tiene duración, se calcula con 5 minutos
// ---------- Tono por cantante ----------
// Cada persona guarda su tono por canción (usuarios.tonos). Una cadena puede tener "voz principal";
// las canciones a las que el director no les cambió el tono a mano se ponen en el tono de esa voz.
const RE_VOZ = /voz|cant|dirige|director|lead/i;
function vozDe(cad) {
  if (!cad) return null;
  if (cad.voz) return cad.voz === "ninguna" ? null : cad.voz;
  const ev = eventos.filter((e) => e.cadenaId === cad.id && e.fecha >= hoyISO())[0];
  return ev?.asignados?.find((a) => RE_VOZ.test(a.rol || ""))?.uid || null;
}
function semisBloque(b, cad) {
  if (b.semis !== undefined) return b.semis || 0;
  const voz = vozDe(cad), c = porId(b.id);
  const suyo = voz && c?.tono && miembroPorId(voz)?.tonos?.[b.id];
  return suyo ? semisEntre(c.tono, suyo) ?? 0 : 0;
}
const deVoz = (b, cad) => b.semis === undefined && semisBloque(b, cad) !== 0;

function duracionCadena(bls) {
  let total = 0, aprox = false;
  for (const b of bls) {
    if (b.t === "c") { const c = porId(b.id); if (!c) continue; if (c.duracion) total += +c.duracion; else { total += MIN_POR_CANCION; aprox = true; } }
    else if (b.t === "m") total += +b.min || 0;
  }
  return { total: Math.round(total), aprox };
}
const textoMin = (m) => m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`;
function horaMas(hhmm, min) { const [h, m] = hhmm.split(":").map(Number); const t = h * 60 + m + min; return `${String(Math.floor(t / 60) % 24).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; }
const hexDe = (b) => COLORES[b.color] ? COLORES[b.color][1] : COLORES[DEFC[b.t]][1];

let cadenaAbierta = null;   // id
let bloques = [];           // copia local de la cadena abierta
let nombreCad = "";
let sucio = false, editando = null, colorAbierto = null;
let incluirAcordes = leer("gda_exp_acordes", false);

const contarCanciones = (k) => (k.bloques || []).filter((b) => b.t === "c" && porId(b.id)).length;
const nuevaCadena = (extra = {}) => ({ nombre: "", bloques: [], creadoPor: user.uid, autor: perfil.nombre, creado: serverTimestamp(), actualizado: serverTimestamp(), ...extra });

function filaCadena(k) {
  const evs = eventos.filter((e) => e.cadenaId === k.id && e.fecha >= hoyISO());
  const cans = (k.bloques || []).filter((b) => b.t === "c" && porId(b.id));
  const dur = duracionCadena(k.bloques || []);
  const voz = miembroPorId(vozDe(k));
  const tonos = veAcordes() ? cans.map((b) => { const c = porId(b.id); return c.tono ? tonoTranspuesto(c.tono, semisBloque(b, k), notacion) : "–"; }) : [];
  const ev = evs[0];
  return `<div class="fila-cad" data-abrir-cad="${k.id}" role="button" tabindex="0">
    <span class="info"><strong>${esc(k.nombre || "Cadena sin nombre")}</strong>
      <span class="cad-datos">
        ${ev ? `<span class="cad-ev">${esc(ev.tipo || "Evento")}, ${esc(fechaLarga(ev.fecha))}${ev.hora ? `, ${hora12(ev.hora)}` : ""}</span>` : `<span class="cad-ev sin">Sin fecha</span>`}
        <span>${cans.length} ${cans.length === 1 ? "canción" : "canciones"}</span>
        ${dur.total ? `<span>${dur.aprox ? "≈ " : ""}${textoMin(dur.total)}</span>` : ""}
        ${voz ? `<span>Voz: ${esc(voz.nombre.split(" ")[0])}</span>` : ""}
      </span>
      ${cans.length ? `<span class="cad-cans">${cans.slice(0, 6).map((b, i) => `<span class="cad-can">${esc(porId(b.id).titulo)}${tonos[i] ? ` <small class="tono">${esc(tonos[i])}</small>` : ""}</span>`).join("")}${cans.length > 6 ? `<span class="cad-can mas">+${cans.length - 6}</span>` : ""}</span>` : `<span class="resumen">Aún sin canciones</span>`}
    </span>
    ${cans.length ? `<button class="chico" data-tocar="${k.id}">Tocar</button>` : ""}
  </div>`;
}
document.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches?.(".fila-cad[role=button]")) e.target.click(); });

function pintarCadenas() {
  const k = cadenaAbierta && cadenaPorId(cadenaAbierta);
  if (cadenaAbierta && !k && cadenas.length) cadenaAbierta = null;
  if (!cadenaAbierta || !k) {
    $("cadenas").innerHTML = `
      <div class="tools"><p class="meta">Arma la lista de canciones para cada culto o ensayo.</p>${esDirector() ? `<button id="btnNuevaCad" class="principal">Nueva cadena</button>` : ""}</div>
      ${hayCadenaLocal() && esDirector() ? `<button class="banda" id="migrar2">Hay una cadena guardada en este dispositivo de la versión anterior. Guardarla en la nube</button>` : ""}
      <div class="lista">${cadenas.map(filaCadena).join("") || vacioHTML({ icono: "cadenas", titulo: "Aún no hay cadenas", texto: "Una cadena es la lista de canciones de un culto o ensayo, con sus tonos y su orden.", botones: esDirector() ? [["cadena", "Armar la primera cadena", true]] : [] })}</div>`;
    return;
  }
  if (!sucio) { bloques = structuredClone(k.bloques || []).map((b) => (b.k ? { ...b, letra: letraBloque(b, k.id) } : b)); nombreCad = k.nombre || ""; }
  pintarEditorCadena(k);
}
$("cadenas").addEventListener("click", async (e) => {
  if (e.target.id === "migrar2") return migrarLocal();
  if (e.target.id === "btnNuevaCad") {
    try { const r = await addDoc(collection(db, "cadenas"), nuevaCadena()); cadenaAbierta = r.id; sucio = false; pintarCadenas(); setTimeout(() => $("nombreCadena")?.focus(), 50); }
    catch (err) { fallo(err); }
  }
});

function pintarEditorCadena(k) {
  const dir = esDirector();
  const focoId = document.activeElement?.id, focoEdt = document.activeElement?.dataset?.edt, focoEdl0 = document.activeElement?.dataset?.edl, selIni = document.activeElement?.selectionStart;
  let n = 0, html = "";
  bloques.forEach((b, i) => {
    const hexB = b.t === "c" ? (COLORES[b.color] ? COLORES[b.color][1] : null) : hexDe(b);
    const sty = hexB ? ` style="--bc:${hexB}"` : "";
    const sel = b.t === "c" ? b.color : (COLORES[b.color] ? b.color : DEFC[b.t]);
    const pal = dir && colorAbierto === i
      ? `<div class="paleta">${Object.entries(COLORES).map(([kk, [nom, hx]]) =>
          `<button class="sw2 ${kk === sel ? "on" : ""}" data-act="setc" data-c="${kk}" data-i="${i}" style="background:${hx}" aria-label="${nom}"></button>`).join("")}</div>`
      : "";
    const ctl = dir ? `<span class="ctl"><button class="dot" data-act="color" data-i="${i}" style="background:${hexB || "#1d2b53"}" aria-label="Cambiar color"></button><button data-act="up" data-i="${i}" aria-label="Subir">↑</button><button data-act="down" data-i="${i}" aria-label="Bajar">↓</button><button data-act="del" data-i="${i}" aria-label="Quitar">✕</button></span>` : "";
    const asa = dir ? `<span class="asa" title="Arrastrar">⠿</span>` : "";
    if (b.t === "c") {
      const c = porId(b.id);
      if (!c) return;
      const idx = n++;
      const letra = b.letra ?? c.letra;
      const semis = semisBloque(b, k);
      const tono = c.tono ? tonoTranspuesto(c.tono, semis, notacion) : "";
      html += `<div class="item" data-i="${i}" data-sec="${esc(c.seccion)}"${sty}>
        <div class="cab">${asa}<h3>${idx + 1}. ${esc(c.titulo)}</h3>${ctl}</div>${pal}
        <div class="item-datos">
          ${dir ? `<span class="transp chico" role="group" aria-label="Tono en esta cadena"><button data-act="tr" data-d="-1" data-i="${i}" aria-label="Bajar medio tono">−</button><span class="tono-act">${esc(tono || (semis ? (semis > 0 ? "+" : "") + semis : "Tono"))}</span><button data-act="tr" data-d="1" data-i="${i}" aria-label="Subir medio tono">+</button></span>`
            : tono && veAcordes() ? `<span class="tono">${esc(tono)}</span>` : ""}
          ${c.bpm ? `<span class="bpm">${esc(c.bpm)} bpm</span>` : ""}
          ${(() => { const vz = miembroPorId(vozDe(k)); if (!vz || !vz.tonos?.[c.id]) return ""; return deVoz(b, k) || (b.semis === undefined) ? `<span class="de-voz">Tono de ${esc(vz.nombre.split(" ")[0])}</span>` : dir ? `<button class="link chico" data-act="tonovoz" data-i="${i}">Usar el tono de ${esc(vz.nombre.split(" ")[0])} (${esc(vz.tonos[c.id])})</button>` : ""; })()}
          ${(() => { const e = estadisticas().get(c.id); return e && diasDesde(e.ultima) <= 21 ? `<span class="repite">Se cantó ${haceTxt(e.ultima)}</span>` : ""; })()}
          <button data-act="tocar" data-n="${idx}" class="chico">Tocar desde aquí</button>
        </div>
        ${dir && editando === i
          ? `<textarea class="ed mono" rows="12" data-edl="${i}" spellcheck="false">${esc(letra)}</textarea>
             <div class="botones"><button data-act="ok" data-i="${i}" class="principal">Listo</button>
             ${b.letra !== undefined ? `<button data-act="orig" data-i="${i}" class="suave">Volver a la letra original</button>` : ""}</div>`
          : `<details><summary>Ver hoja</summary><div class="hoja mini${veAcordes() ? "" : " sin-ac"}">${hojaHTML(letra, { acordes: veAcordes(), semis, tono: c.tono, notacion })}</div></details>
             ${dir ? `<div class="botones"><button data-act="edit" data-i="${i}" class="chico">Editar letra solo para esta cadena${b.letra !== undefined ? " (editada)" : ""}</button></div>` : ""}`}
      </div>`;
    } else if (b.t === "e") {
      html += `<div class="enc" data-i="${i}"${sty}>${asa}${dir ? `<input data-edt="${i}" value="${esc(b.texto)}" aria-label="Encabezado">` : `<span class="enc-t">${esc(b.texto)}</span>`}${ctl}${pal}</div>`;
    } else if (b.t === "r") {
      html += `<div class="ritmo" data-i="${i}"${sty}>${asa}<span class="etq2">Cambio de ritmo:</span>${dir ? `<input data-edt="${i}" value="${esc(b.texto)}" aria-label="Ritmo">` : `<strong>${esc(b.texto)}</strong>`}${ctl}${pal}</div>`;
    } else if (b.t === "m") {
      html += `<div class="momento" data-i="${i}"${sty}>${asa}
        ${dir ? `<select data-edt="${i}" aria-label="Momento del culto">${[...new Set([...MOMENTOS, b.texto].filter(Boolean))].map((x) => `<option ${x === b.texto ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>
          <label class="min-l"><input data-edm="${i}" type="number" min="0" max="180" step="1" inputmode="numeric" value="${esc(b.min ?? "")}" aria-label="Minutos"> min</label>` : `<strong>${esc(b.texto)}</strong><span class="meta">${b.min ? `${b.min} min` : ""}</span>`}${ctl}${pal}</div>`;
    } else if (ETQ[b.t]) {
      html += `<div class="puente t-${b.t}" data-i="${i}"${sty}><div class="cab">${asa}<strong>${ETQ[b.t][0]}</strong>${ctl}</div>${pal}
        ${dir ? `<textarea data-edt="${i}" rows="2" placeholder="${ETQ[b.t][1]}">${esc(b.texto)}</textarea>` : `<p>${esc(b.texto)}</p>`}</div>`;
    }
  });
  const evs = eventos.filter((e) => e.cadenaId === k.id);
  $("cadenas").innerHTML = `
    <div class="cad-top">
      <button class="link" id="volverCad">← Todas las cadenas</button>
      <span id="estadoGuardado" class="meta">${sucio ? "Guardando…" : dir ? "Guardado" : ""}</span>
    </div>
    ${dir ? `<input id="nombreCadena" class="nombre" maxlength="60" placeholder="Nombre de la cadena (ej. Culto general)" value="${esc(nombreCad)}">`
      : `<h2 class="nombre-ro">${esc(nombreCad || "Cadena sin nombre")}</h2>`}
    ${evs.length ? `<p class="meta">Para: ${evs.map((e) => `${esc(e.titulo)}, ${esc(fechaLarga(e.fecha))}`).join("; ")}</p>` : ""}
    ${(() => {
      const auto = (() => { const ev = eventos.filter((e) => e.cadenaId === k.id && e.fecha >= hoyISO())[0]; return miembroPorId(ev?.asignados?.find((a) => RE_VOZ.test(a.rol || ""))?.uid); })();
      const voz = miembroPorId(vozDe(k));
      if (!dir) return voz ? `<p class="meta voz-cad">Voz principal: <b>${esc(voz.nombre)}</b>${miembros.some((m) => m.tonos) ? " (las canciones salen en su tono)" : ""}</p>` : "";
      return `<label class="voz-cad">Voz principal <select id="vozCadena">
        <option value="">${auto ? `La del evento (${esc(auto.nombre)})` : "La del evento (nadie asignado)"}</option>
        ${miembros.filter((m) => m.rol !== "pendiente").map((m) => `<option value="${m.id}" ${k.voz === m.id ? "selected" : ""}>${esc(m.nombre)}${m.tonos && Object.keys(m.tonos).length ? ` · ${Object.keys(m.tonos).length} tonos guardados` : ""}</option>`).join("")}
        <option value="ninguna" ${k.voz === "ninguna" ? "selected" : ""}>Ninguna (tonos originales)</option></select></label>`;
    })()}
    <div class="cad-acc-top">
      <button id="btnTocar" class="principal" ${n ? "" : "disabled"}>Tocar cadena</button>
      ${dir ? `<button id="btnElegir">Agregar canciones</button>` : ""}
    </div>
    ${dir ? `<div class="herram">
        <span>Agregar:</span>
        ${SECCIONES.concat("Ofrenda").map((s) => `<button data-nuevo="e:${s}">${s}</button>`).join("")}
        <button data-nuevo="i:">Intro</button><button data-nuevo="p:">Puente</button><button data-nuevo="s:">Solo</button>
        <select id="selRitmo" aria-label="Ritmo"><option>Marcha</option><option>Disco</option><option>Rock</option><option>Balada</option><option>Cumbia</option><option>Salsa</option></select>
        <button id="btnRitmo">Cambio de ritmo</button>
        <select id="selMomento" aria-label="Momento del culto">${MOMENTOS.map((x) => `<option>${x}</option>`).join("")}</select>
        <button id="btnMomento">Agregar momento</button>
      </div>` : ""}
    ${(() => { const d = duracionCadena(bloques); if (!d.total) return ""; const ev = evs.find((e) => e.hora && e.fecha >= hoyISO()) || evs.find((e) => e.hora); return `<p class="duracion-cad">Duración ${d.aprox ? "aproximada" : ""}: <b>${textoMin(d.total)}</b>${ev ? ` · si empieza a las ${hora12(ev.hora)}, termina cerca de las ${hora12(horaMas(ev.hora, d.total))}` : ""}${d.aprox ? `<span class="meta"> (las canciones sin duración se calculan con ${MIN_POR_CANCION} min)</span>` : ""}</p>`; })()}
    <div id="zona" class="zona">${html || vacioHTML({ icono: "cadenas", titulo: "La cadena está vacía", texto: dir ? "Toca “Agregar canciones” o, en computadora, arrastra aquí." : "Aún no tiene canciones; el director las va a agregar." })}</div>
    <label class="check solo-acordes"><input type="checkbox" id="chkAcordes" ${incluirAcordes ? "checked" : ""}> Incluir acordes al copiar, descargar o imprimir</label>
    <div class="acciones">
      <button id="btnCopiar">Copiar para WhatsApp</button>
      <button id="btnPdf">PDF / Compartir</button>
      <button id="btnTxt">Descargar TXT</button>
      <button id="btnImprimir">Imprimir</button>
      ${dir ? `<button id="btnInvitados">${k.publica?.token ? "Enlace para invitados ✓" : "Enlace para invitados"}</button>` : ""}
      ${dir ? `<button id="btnDuplicar" class="suave">Duplicar cadena</button><button id="btnBorrarCad" class="peligro">Borrar cadena</button>` : ""}
    </div>`;
  if (focoId === "nombreCadena") { const el = $("nombreCadena"); el.focus(); try { el.setSelectionRange(selIni, selIni); } catch {} }
  const focoEdl = focoEdl0;
  if (focoEdl !== undefined) { const el = $("cadenas").querySelector(`[data-edl="${focoEdl}"]`); if (el) { el.focus(); try { el.setSelectionRange(selIni, selIni); } catch {} } }
  if (focoEdt !== undefined) { const el = $("cadenas").querySelector(`[data-edt="${focoEdt}"]`); if (el) { el.focus(); try { el.setSelectionRange(selIni, selIni); } catch {} } }
  conectarZona();
}

// Guardado automático en la nube
function cambio({ repintar = true } = {}) {
  sucio = true;
  const st = $("estadoGuardado"); if (st) st.textContent = "Guardando…";
  clearTimeout(cambio.t);
  bloques.forEach((b) => { if (b.t === "c" && b.letra !== undefined && !b.k) b.k = Math.random().toString(36).slice(2, 9); });
  const id = cadenaAbierta, datos = { nombre: nombreCad.trim(), bloques: structuredClone(bloques) };
  cambio.t = setTimeout(async () => {
    try {
      await guardarCadena(id, datos);
      const kp = cadenaPorId(id);
      if (kp?.publica?.token) actualizarPublica(id, datos.bloques, datos.nombre, kp.publica).catch(() => {});
      if (id === cadenaAbierta) { sucio = false; const s2 = $("estadoGuardado"); if (s2) s2.textContent = navigator.onLine ? "Guardado" : "Guardado en el dispositivo; se subirá al volver la conexión"; }
    } catch (e) { fallo(e); }
  }, 700);
  if (repintar) { const k = cadenaPorId(cadenaAbierta); if (k) pintarEditorCadena(k); }
}
function mover(de, a) {
  if (a < 0 || a >= bloques.length || de === a) return;
  bloques.splice(a, 0, bloques.splice(de, 1)[0]);
  editando = null; colorAbierto = null;
}

function conectarZona() {
  const zona = $("zona");
  if (!zona || !esDirector()) return;
  zona.addEventListener("pointerdown", (e) => { const a = e.target.closest(".asa"); if (a) a.closest("[data-i]").draggable = true; });
  zona.addEventListener("dragstart", (e) => { const b = e.target.closest("[data-i]"); if (b) e.dataTransfer.setData("text/plain", "b:" + b.dataset.i); });
  zona.addEventListener("dragend", () => zona.querySelectorAll("[data-i]").forEach((b) => (b.draggable = false)));
  zona.addEventListener("dragover", (e) => { e.preventDefault(); zona.classList.add("sobre"); });
  zona.addEventListener("dragleave", () => zona.classList.remove("sobre"));
  zona.addEventListener("drop", (e) => {
    e.preventDefault(); zona.classList.remove("sobre");
    const d = e.dataTransfer.getData("text/plain");
    const obj = e.target.closest("[data-i]");
    const pos = obj ? +obj.dataset.i : bloques.length;
    if (d.startsWith("b:")) mover(+d.slice(2), Math.min(pos, bloques.length - 1));
    else if (porId(d)) bloques.splice(pos, 0, { t: "c", id: d });
    cambio();
  });
}

$("cadenas").addEventListener("change", async (e) => {
  if (e.target.id !== "vozCadena" || !cadenaAbierta) return;
  try { await updateDoc(doc(db, "cadenas", cadenaAbierta), { voz: e.target.value || deleteField() }); }
  catch (err) { fallo(err); }
});
$("cadenas").addEventListener("input", (e) => {
  const t = e.target;
  if (t.id === "nombreCadena") { nombreCad = t.value; return cambio({ repintar: false }); }
  if (t.dataset.edt !== undefined) { bloques[+t.dataset.edt].texto = t.value; cambio({ repintar: t.tagName === "SELECT" }); }
  if (t.dataset.edm !== undefined) { bloques[+t.dataset.edm].min = t.value === "" ? null : Math.max(0, Math.min(180, +t.value)); cambio({ repintar: false }); const d = duracionCadena(bloques); const p = $("cadenas").querySelector(".duracion-cad b"); if (p) p.textContent = textoMin(d.total); }
  if (t.dataset.edl !== undefined) { bloques[+t.dataset.edl].letra = t.value; cambio({ repintar: false }); }
});
$("cadenas").addEventListener("change", (e) => {
  if (e.target.id === "chkAcordes") { incluirAcordes = e.target.checked; guardar("gda_exp_acordes", incluirAcordes); }
});
$("cadenas").addEventListener("click", async (e) => {
  const t = e.target;
  if (t.id === "volverCad") { cadenaAbierta = null; editando = null; return pintarCadenas(); }
  if (t.id === "btnTocar") return abrirEscenario(cadenaAbierta, 0);
  if (t.id === "btnElegir") return abrirElegir();
  if (t.id === "btnRitmo") { bloques.push({ t: "r", texto: $("selRitmo").value }); return cambio(); }
  if (t.id === "btnMomento") { const m = $("selMomento").value; bloques.push({ t: "m", texto: m, min: m === "Predicación" ? 40 : m === "Ofrenda" || m === "Anuncios" ? 5 : 3 }); return cambio(); }
  const nv = t.closest("[data-nuevo]")?.dataset.nuevo;
  if (nv) { const [tt, texto] = nv.split(":"); bloques.push({ t: tt, texto }); return cambio(); }
  if (t.id === "btnCopiar") return copiarCadena();
  if (t.id === "btnInvitados") return abrirInvitados();
  if (t.id === "btnTxt") return descargarTxt();
  if (t.id === "btnPdf") return compartirPdf();
  if (t.id === "btnImprimir") return imprimir();
  if (t.id === "btnDuplicar") {
    try { const ref = doc(collection(db, "cadenas")); await guardarCadena(ref.id, nuevaCadena({ nombre: (nombreCad || "Cadena") + " (copia)", bloques: structuredClone(bloques).map(({ k, ...b }) => b) }), true); const r = ref; cadenaAbierta = r.id; sucio = false; aviso("Cadena duplicada"); pintarCadenas(); }
    catch (err) { fallo(err); }
    return;
  }
  if (t.id === "btnBorrarCad") {
    if (!await preguntar(`¿Borrar la cadena “${nombreCad || "sin nombre"}”? Las canciones siguen en el repertorio y la cadena queda 30 días en la papelera.`)) return;
    try {
      clearTimeout(cambio.t);
      const k = cadenas.find((x) => x.id === cadenaAbierta) || {};
      const id = cadenaAbierta; cadenaAbierta = null; sucio = false;
      await aPapelera("cadena", { ...k, id, nombre: nombreCad.trim(), bloques: structuredClone(bloques) }, nombreCad.trim() || "Cadena sin nombre");
      pintarCadenas();
    } catch (err) { fallo(err); }
    return;
  }
  const b = t.closest("[data-act]");
  if (!b) return;
  const i = +b.dataset.i, a = b.dataset.act;
  if (a === "tocar") return abrirEscenario(cadenaAbierta, +b.dataset.n);
  if (a === "up") mover(i, i - 1);
  if (a === "down") mover(i, i + 1);
  if (a === "del") { bloques.splice(i, 1); editando = null; colorAbierto = null; }
  if (a === "color") colorAbierto = colorAbierto === i ? null : i;
  if (a === "setc") { bloques[i].color = b.dataset.c; colorAbierto = null; }
  if (a === "tr") {
    const k0 = cadenaPorId(cadenaAbierta);
    const s = (semisBloque(bloques[i], k0) + +b.dataset.d + 18) % 12 - 6;
    // Con voz principal, el 0 se guarda para que la canción quede en su tono original y no en el de la voz
    if (s || vozDe(k0)) bloques[i].semis = s; else delete bloques[i].semis;
  }
  if (a === "tonovoz") delete bloques[i].semis;
  if (a === "edit") editando = i;
  if (a === "ok") editando = null;
  if (a === "orig") { delete bloques[i].letra; editando = null; }
  cambio();
});

// Elegir canciones para la cadena abierta
let filtroElegir = "Todas";
function abrirElegir() { $("elegirBuscar").value = ""; pintarElegir(); $("dlgElegir").showModal(); }
function pintarElegir() {
  $("elegirChips").innerHTML = ["Todas", ...SECCIONES].map((s) => `<button class="chip ${s === filtroElegir ? "on" : ""}" data-s="${s}">${s}</button>`).join("");
  const q = norm($("elegirBuscar").value);
  const yaEn = new Set(bloques.filter((b) => b.t === "c").map((b) => b.id));
  $("elegirLista").innerHTML = canciones.filter((c) => coincide(c, q, filtroElegir)).map((c) => `
    <button class="cancion ${yaEn.has(c.id) ? "ya" : ""}" data-sec="${esc(c.seccion)}" data-elegir="${c.id}">
      <span class="info"><strong>${esc(c.titulo)}</strong><span class="meta"><span class="etq">${esc(c.seccion)}</span>${c.tono ? esc(tonoTranspuesto(c.tono, 0, notacion)) : ""}</span></span>
      <span class="mas" aria-hidden="true">${yaEn.has(c.id) ? "✓" : "+"}</span>
    </button>`).join("") || `<div class="vacio">Ninguna canción coincide.</div>`;
}
$("elegirBuscar").addEventListener("input", pintarElegir);
$("elegirChips").addEventListener("click", (e) => { const s = e.target.dataset.s; if (s) { filtroElegir = s; pintarElegir(); } });
$("elegirLista").addEventListener("click", (e) => {
  const id = e.target.closest("[data-elegir]")?.dataset.elegir;
  if (!id) return;
  bloques.push({ t: "c", id });
  cambio();
  pintarElegir();
  aviso(`“${porId(id).titulo}” agregada`);
});

// Migrar la cadena guardada en el dispositivo (versión anterior)
function hayCadenaLocal() { const l = leer("gda_bloques", []); return Array.isArray(l) && l.length > 0 && !leer("gda_migrada", false); }
async function migrarLocal() {
  const l = leer("gda_bloques", []);
  try {
    const r = doc(collection(db, "cadenas"));
    await guardarCadena(r.id, nuevaCadena({ nombre: leer("gda_nombre_cadena", "") || "Mi cadena", bloques: l }), true);
    guardar("gda_migrada", true);
    cadenaAbierta = r.id; sucio = false;
    aviso("Cadena guardada en la nube");
    ir("cadenas");
  } catch (e) { fallo(e); }
}

// ---------- Enlace para invitados: una copia de la cadena que se ve sin cuenta ----------
const enlaceInv = (token) => `${location.origin}${location.pathname.replace(/[^/]*$/, "")}invitado.html?c=${token}`;
async function actualizarPublica(cadId, bls, nombre, pub) {
  const items = [];
  for (const b of bls || []) {
    if (b.t === "c") {
      const c = porId(b.id); if (!c) continue;
      let letra = b.letra ?? (b.k ? letrasConAcordes.get(`cad_${cadId}_${b.k}`) : undefined) ?? c.letra;
      if (!pub.acordes) letra = soloLetra(letra);
      items.push({ t: "c", titulo: c.titulo, artista: c.artista || "", tono: pub.acordes ? c.tono || "" : "", semis: pub.acordes ? semisBloque(b, cadenaPorId(cadId)) : 0, bpm: c.bpm || null, letra });
    } else if (b.t === "m") items.push({ t: "m", texto: b.texto || "", min: b.min || null });
    else if (b.t === "e" || b.t === "r") items.push({ t: b.t, texto: b.texto || "" });
  }
  await setDoc(doc(db, "publicas", pub.token), { nombre: nombre || "Cadena", ministerio: ministerio?.nombre || "", acordes: !!pub.acordes, items, cadenaId: cadId, actualizado: serverTimestamp() });
}
function abrirInvitados() {
  const k = cadenaPorId(cadenaAbierta); if (!k) return;
  const pub = k.publica;
  $("invEstado").innerHTML = pub?.token
    ? `<p>Enlace activo${pub.acordes ? " con acordes" : " solo con letras"}. Quien lo tenga ve esta cadena sin necesitar cuenta.</p><input id="invUrl" readonly value="${esc(enlaceInv(pub.token))}" aria-label="Enlace para invitados">`
    : `<p>Crea un enlace para que un músico invitado vea esta cadena sin tener cuenta. Solo verá esta cadena, nada más del ministerio.</p>`;
  $("invAcordes").checked = pub ? !!pub.acordes : true;
  $("invAcordesL").hidden = !!pub?.token;
  $("btnInvCrear").hidden = !!pub?.token;
  ["btnInvCopiar", "btnInvCompartir", "btnInvActualizar", "btnInvQuitar"].forEach((b) => ($(b).hidden = !pub?.token));
  $("btnInvCompartir").hidden = !pub?.token || !navigator.share;
  $("dlgInvitados").showModal();
}
$("btnInvCrear").onclick = async () => {
  try {
    const token = Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => x.toString(36).padStart(2, "0")).join("").slice(0, 20);
    const pub = { token, acordes: $("invAcordes").checked };
    await actualizarPublica(cadenaAbierta, bloques, nombreCad.trim(), pub);
    await updateDoc(doc(db, "cadenas", cadenaAbierta), { publica: pub });
    const k = cadenaPorId(cadenaAbierta); if (k) k.publica = pub;
    abrirInvitados(); aviso("Enlace creado");
  } catch (e) { fallo(e, "No se pudo crear el enlace."); }
};
$("btnInvCopiar").onclick = async () => { try { await navigator.clipboard.writeText($("invUrl").value); aviso("Enlace copiado"); } catch { $("invUrl").select(); } };
$("btnInvCompartir").onclick = () => navigator.share?.({ title: nombreCad || "Cadena", text: `Cadena de alabanza: ${nombreCad || ""}`, url: $("invUrl").value }).catch(() => {});
$("btnInvActualizar").onclick = async () => { const k = cadenaPorId(cadenaAbierta); try { await actualizarPublica(cadenaAbierta, bloques, nombreCad.trim(), k.publica); aviso("Enlace actualizado con lo último de la cadena"); } catch (e) { fallo(e); } };
$("btnInvQuitar").onclick = async () => {
  if (!await preguntar("Quien tenga el enlace ya no podrá ver la cadena. ¿Quitar el enlace?")) return;
  const k = cadenaPorId(cadenaAbierta);
  try { const b = writeBatch(db); b.delete(doc(db, "publicas", k.publica.token)); b.update(doc(db, "cadenas", cadenaAbierta), { publica: null }); await b.commit(); k.publica = null; $("dlgInvitados").close(); aviso("Enlace quitado"); pintarEditorCadena(k); } catch (e) { fallo(e); }
};

// ---------- Cancionero en PDF ----------
async function hacerCancionero() {
  const todas = $("cancTodas").checked;
  const lista = (todas ? canciones : canciones.filter((c) => filtro === "Todas" || c.seccion === filtro));
  if (!lista.length) return aviso("No hay canciones para el cancionero");
  const conAc = veAcordes() && $("cancAcordes").checked;
  $("btnCancPdf").disabled = true; $("btnCancPdf").textContent = "Preparando…";
  try {
    const items = lista.map((c) => ({ titulo: c.titulo, artista: c.artista || "", seccion: c.seccion || "", tono: conAc ? c.tono || "" : "",
      letra: textoPlano(c.letra, { acordes: conAc, semis: 0, tono: c.tono, notacion }) }));
    const blob = await crearCancionero(items, { titulo: ministerio?.nombre || "Generación de Adoradores", subtitulo: todas || filtro === "Todas" ? "Cancionero" : `Cancionero · ${filtro}`, conAcordes: conAc });
    bajar(blob, `cancionero-${slug(ministerio?.nombre || "gda")}-${hoyISO()}.pdf`);
    $("dlgCancionero").close();
    aviso(`Cancionero listo: ${lista.length} canciones`);
  } catch (e) { fallo(e, "No se pudo crear el PDF."); }
  finally { $("btnCancPdf").disabled = false; $("btnCancPdf").textContent = "Crear PDF"; }
}
$("btnCancionero").onclick = () => { $("cancFiltro").textContent = filtro === "Todas" ? "" : `Solo ${filtro}`; $("cancSoloL").hidden = filtro === "Todas"; $("cancTodas").checked = filtro === "Todas"; $("dlgCancionero").showModal(); };
$("btnCancPdf").onclick = hacerCancionero;

// ---------- Exportar cadena ----------
function lineas() {
  const out = [];
  let n = 0;
  bloques.forEach((b) => {
    if (b.t === "c") {
      const c = porId(b.id);
      if (!c) return;
      const semis = semisBloque(b, cadenaPorId(cadenaAbierta));
      out.push({
        t: "c", n: ++n, titulo: c.titulo, tono: c.tono ? tonoTranspuesto(c.tono, semis, notacion) : "",
        letra: textoPlano(b.letra ?? c.letra, { acordes: incluirAcordes && veAcordes(), semis, tono: c.tono, notacion }),
        color: COLORES[b.color] ? COLORES[b.color][1] : null
      });
    } else if (b.t === "m") out.push({ t: "m", texto: (b.texto || "").trim() + (b.min ? ` (${b.min} min)` : ""), color: hexDe(b) });
    else if ((b.texto || "").trim() || ETQ[b.t]) out.push({ t: b.t, texto: (b.texto || "").trim(), color: hexDe(b) });
  });
  return out;
}
const tituloCad = () => nombreCad.trim() || "Cadena de alabanza";
const ETQ_PDF = { ...ETQ, m: ["Momento", ""] };
function textoCadena() {
  const l = lineas();
  if (!l.length) return "";
  const cuerpo = l.map((x) =>
    x.t === "c" ? `${x.n}. ${x.titulo.toUpperCase()}${incluirAcordes && veAcordes() && x.tono ? ` (${x.tono})` : ""}\n\n${x.letra}`
    : x.t === "e" ? `===== ${x.texto.toUpperCase()} =====`
    : x.t === "r" ? `>> Cambio de ritmo: ${x.texto}`
    : x.t === "m" ? `--- ${x.texto} ---`
    : `${ETQ[x.t][0].toUpperCase()}${x.texto ? ": " + x.texto : ""}`).join("\n\n");
  return `${tituloCad().toUpperCase()}\n\n${cuerpo}`;
}
async function copiarCadena() {
  const t = textoCadena();
  if (!t) return aviso("La cadena está vacía");
  try { await navigator.clipboard.writeText(incluirAcordes && veAcordes() ? "```\n" + t + "\n```" : t); aviso("Copiada. Pégala en WhatsApp"); } catch { aviso("No se pudo copiar. Usa Descargar TXT"); }
}
function descargarTxt() {
  const t = textoCadena();
  if (!t) return aviso("La cadena está vacía");
  bajar(new Blob([t], { type: "text/plain;charset=utf-8" }), slug(tituloCad()) + ".txt");
}
function imprimir() {
  const l = lineas();
  if (!l.length) return aviso("La cadena está vacía");
  const imp = $("impresion");
  imp.classList.toggle("con-acordes", incluirAcordes && veAcordes());
  imp.innerHTML = `<h1>${esc(tituloCad())}</h1>` + l.map((x) =>
    x.t === "c" ? `<section><h2${x.color ? ` style="color:${x.color}"` : ""}>${x.n}. ${esc(x.titulo)}${incluirAcordes && veAcordes() && x.tono ? ` <small>(${esc(x.tono)})</small>` : ""}</h2><pre>${esc(x.letra)}</pre></section>`
    : x.t === "e" ? `<div class="enc-p" style="background:${x.color}">${esc(x.texto)}</div>`
    : x.t === "r" ? `<div class="rit-p" style="color:${x.color}">Cambio de ritmo: ${esc(x.texto)}</div>`
    : x.t === "m" ? `<div class="rit-p" style="color:${x.color}">${esc(x.texto)}</div>`
    : `<div class="pue-p" style="color:${x.color}">${ETQ[x.t][0]}${x.texto ? ": " + esc(x.texto) : ""}</div>`).join("");
  const antes = document.title;
  document.title = tituloCad();
  window.print();
  document.title = antes;
}
async function compartirPdf() {
  const l = lineas();
  if (!l.length) return aviso("La cadena está vacía");
  aviso("Preparando PDF…");
  const nombreArchivo = slug(tituloCad()) + ".pdf";
  try {
    const blob = await crearPdf(l, { titulo: tituloCad(), conAcordes: incluirAcordes && veAcordes(), etiquetas: ETQ_PDF });
    const file = new File([blob], nombreArchivo, { type: "application/pdf" });
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: tituloCad() }); return; }
    bajar(blob, nombreArchivo);
  } catch (e) {
    if (e?.name === "AbortError") return;
    console.error(e);
    aviso("No se pudo crear el PDF. Abriendo impresión…");
    setTimeout(imprimir, 900);
  }
}

// ---------- Agenda ----------
let verPasados = false;
let vistaAgenda = "proximos", mesVista = null, diaSel = null;
function pintarAgenda() {
  const hoy = hoyISO();
  const segm = `<div class="segm chico" role="tablist">
        <button role="tab" aria-selected="${vistaAgenda === "proximos"}" data-vag="proximos">Próximos</button>
        <button role="tab" aria-selected="${vistaAgenda === "mes"}" data-vag="mes">Mes</button>
        <button role="tab" aria-selected="${vistaAgenda === "pasados"}" data-vag="pasados">Pasados</button>
      </div>`;
  let cuerpo = "";
  if (vistaAgenda === "mes") {
    mesVista ||= hoy.slice(0, 7);
    const [Y, M] = mesVista.split("-").map(Number);
    const primero = new Date(Y, M - 1, 1), dias = new Date(Y, M, 0).getDate();
    const hueco = (primero.getDay() + 6) % 7; // semana empieza en lunes
    const porDia = new Map();
    eventos.filter((e) => e.fecha.startsWith(mesVista)).forEach((e) => { const d = +e.fecha.slice(8); porDia.set(d, [...(porDia.get(d) || []), e]); });
    let celdas = "";
    for (let n = 0; n < hueco; n++) celdas += `<span class="cal-vacia"></span>`;
    for (let d = 1; d <= dias; d++) {
      const iso = `${mesVista}-${String(d).padStart(2, "0")}`;
      const evs = porDia.get(d) || [];
      const mio = evs.some((e) => (e.asignados || []).some((a) => a.uid === user.uid));
      const cumpl = cumplesDe(iso);
      celdas += `<button class="cal-dia ${iso === hoy ? "hoy" : ""} ${iso === diaSel ? "sel" : ""} ${evs.length ? "con" : ""} ${iso < hoy ? "pasado" : ""}" data-dia="${iso}" aria-label="${d} de ${MESES[M - 1]}${evs.length ? `: ${evs.map((e) => e.titulo).join(", ")}` : ""}">
        <span class="n">${d}</span><span class="puntos">${evs.slice(0, 3).map((e) => `<i class="t-${norm(e.tipo)}"></i>`).join("")}${cumpl.length ? `<i class="t-cumple" title="Cumpleaños"></i>` : ""}</span>${mio ? `<b class="cal-mio" aria-hidden="true"></b>` : ""}</button>`;
    }
    const delDia = diaSel && diaSel.startsWith(mesVista) ? eventos.filter((e) => e.fecha === diaSel) : eventos.filter((e) => e.fecha.startsWith(mesVista));
    cuerpo = `<div class="cal">
      <div class="cal-cab"><button data-mes="-1" class="ib" aria-label="Mes anterior">${ico("izq")}</button><strong>${MESES[M - 1][0].toUpperCase() + MESES[M - 1].slice(1)} ${Y}</strong><button data-mes="1" class="ib" aria-label="Mes siguiente">${ico("der")}</button></div>
      <div class="cal-sem">${["L", "M", "M", "J", "V", "S", "D"].map((x) => `<span>${x}</span>`).join("")}</div>
      <div class="cal-grid">${celdas}</div>
      <p class="cal-ley"><i class="t-culto"></i>Culto <i class="t-ensayo"></i>Ensayo <i class="t-especial"></i>Especial <i class="t-cumple"></i>Cumpleaños <b class="cal-mio"></b>Te toca</p>
    </div>
    ${(() => { const iso0 = diaSel && diaSel.startsWith(mesVista) ? diaSel : null; const cs = iso0 ? cumplesDe(iso0) : miembros.filter((m) => m.cumple && m.rol !== "pendiente" && m.cumple.startsWith(mesVista.slice(5))); return cs.length ? `<div class="cumples">${cs.sort((a, b) => a.cumple.localeCompare(b.cumple)).map((m) => `<div class="cumple">${avHTML(m, "mini-av")}<span><strong>${esc(m.nombre)}</strong> cumple años el ${+m.cumple.slice(3)} de ${MESES[+m.cumple.slice(0, 2) - 1]}</span></div>`).join("")}</div>` : ""; })()}
    <h2 class="sec-t mes">${diaSel && diaSel.startsWith(mesVista) ? esc(fechaLarga(diaSel)[0].toUpperCase() + fechaLarga(diaSel).slice(1)) : "Todo el mes"}</h2>
    <div class="eventos">${delDia.map((e) => tarjetaEvento(e)).join("") || `<div class="vacio">Nada programado${diaSel ? " ese día" : " este mes"}.${esDirector() ? ` <button class="link" id="btnEventoDia">Crear evento${diaSel ? " ese día" : ""}</button>` : ""}</div>`}</div>`;
  } else {
    const pas = vistaAgenda === "pasados";
    const lista = pas ? eventos.filter((e) => e.fecha < hoy).reverse() : eventos.filter((e) => e.fecha >= hoy);
    let mesActual = "", html = "";
    for (const ev of lista) {
      const f = fechaDe(ev.fecha);
      const mes = `${MESES[f.getMonth()]} ${f.getFullYear()}`;
      if (mes !== mesActual) { html += `<h2 class="sec-t mes">${mes[0].toUpperCase() + mes.slice(1)}</h2>`; mesActual = mes; }
      html += tarjetaEvento(ev);
    }
    const cs = pas ? [] : proximosCumples(30);
    if (cs.length) html = `<div class="cumples">${cs.map(({ m, falta, iso }) => `<div class="cumple">${avHTML(m, "mini-av")}<span><strong>${esc(m.nombre)}</strong> ${falta === 0 ? "cumple años hoy" : `cumple años el ${esc(fechaLarga(iso))}`}</span></div>`).join("")}</div>` + html;
    cuerpo = `<div class="eventos">${html || (pas
      ? vacioHTML({ icono: "agenda", titulo: "No hay eventos pasados recientes" })
      : vacioHTML({ icono: "agenda", titulo: "No hay eventos próximos", texto: esDirector() ? "Programa cultos y ensayos; puedes hacer que se repitan cada semana." : "Cuando se programe un culto o ensayo, aparecerá aquí con tu turno.", botones: esDirector() ? [["evento", "Nuevo evento", true], ["pasados", "Ver pasados"]] : [["pasados", "Ver pasados"]] }))}</div>`
      + (pas && !antiguos.cargados ? `<button id="btnAntiguos" class="mas-antiguos">Ver eventos anteriores al ${esc(fechaLarga(limiteEventos()))}</button>` : "");
  }
  const nd = (perfil?.noDisponible || []).filter((d) => d >= hoy).length;
  $("agenda").innerHTML = `<div class="tools">${segm}<span class="fila-izq">${esDirector() ? `<button id="btnNuevoEvento" class="principal">Nuevo evento</button>` : ""}<button id="btnMisFechas">Mis fechas no disponibles${nd ? ` (${nd})` : ""}</button></span></div>${cuerpo}`;
}
$("agenda").addEventListener("click", (e) => {
  const ant = e.target.closest("#btnAntiguos");
  if (ant) { ant.disabled = true; ant.textContent = "Cargando…"; cargarAntiguos().catch(() => { ant.disabled = false; ant.textContent = "Reintentar"; }); return; }
  const t = e.target;
  const v = t.closest("[data-vag]"); if (v) { vistaAgenda = v.dataset.vag; diaSel = null; return pintarAgenda(); }
  const m = t.closest("[data-mes]");
  if (m) { const [Y, M] = mesVista.split("-").map(Number); const f = new Date(Y, M - 1 + +m.dataset.mes, 1); mesVista = `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}`; diaSel = null; return pintarAgenda(); }
  const d = t.closest("[data-dia]"); if (d) { diaSel = diaSel === d.dataset.dia ? null : d.dataset.dia; return pintarAgenda(); }
  if (t.id === "btnNuevoEvento") abrirEvento(null);
  if (t.id === "btnMisFechas") abrirMisFechas();
  if (t.id === "btnEventoDia") { abrirEvento(null); if (diaSel) formE.fecha.value = diaSel; }
});

let editandoEvento = null;
const formE = $("formEvento");
function abrirEvento(ev) {
  editandoEvento = ev?.id || null;
  formE.reset();
  $("dlgEventoTit").textContent = ev ? "Editar evento" : "Nuevo evento";
  $("btnBorrarEvento").hidden = !ev;
  formE.cadenaId.innerHTML = `<option value="">Sin cadena por ahora</option>` + cadenas.map((k) => `<option value="${k.id}">${esc(k.nombre || "Cadena sin nombre")}</option>`).join("");
  if (ev) {
    formE.tipo.value = ev.tipo || "Culto";
    ["titulo", "fecha", "hora", "lugar", "cadenaId", "notas"].forEach((k) => (formE[k].value = ev[k] || ""));
  } else formE.fecha.value = hoyISO();
  // Repetir solo al crear; al editar uno de una serie se avisa
  $("repetirCampo").hidden = !!ev;
  const serieN = ev?.serie ? eventos.filter((x) => x.serie === ev.serie && x.fecha >= ev.fecha).length : 0;
  $("serieInfo").hidden = !ev?.serie;
  $("serieInfo").textContent = ev?.serie ? `Este evento se repite (${serieN === 1 ? "es el último" : `quedan ${serieN} desde este`}). Al guardar te preguntaré si cambias solo este o también los siguientes.` : "";
  pintarRepetir();
  const asig = new Map((ev?.asignados || []).map((a) => [a.uid, a.rol]));
  $("eventoEquipo").innerHTML = miembros.filter((m) => m.rol !== "pendiente").map((m) => {
    const opciones = [...new Set([...(m.instrumentos || []), ...INSTRUMENTOS])];
    const rol = asig.get(m.id) || (m.instrumentos || [])[0] || "Coros";
    return `<div class="asig">
      <label class="check"><input type="checkbox" data-asig="${m.id}" ${asig.has(m.id) ? "checked" : ""}>${avHTML(m, "mini-av")}${esc(m.nombre)} <span class="no-disp" data-ndm="${m.id}" hidden>No disponible</span></label>
      <select data-asig-rol="${m.id}" aria-label="Qué hace ${esc(m.nombre)}">${opciones.map((o) => `<option ${o === rol ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>
    </div>`;
  }).join("") || `<p class="hint">Aún no hay nadie en el equipo.</p>`;
  marcarNoDisponibles();
  $("sugInfo").textContent = "";
  $("dlgEvento").showModal();
}
// ---------- Eventos que se repiten ----------
function fechasSerie(inicio, cada, veces) {
  const out = [inicio], d0 = fechaDe(inicio);
  const semanaDelMes = Math.ceil(d0.getDate() / 7), dia = d0.getDay();
  for (let i = 1; i < veces; i++) {
    let f;
    if (cada === "mes") {
      // Mismo día de la semana y misma semana del mes (ej. "el segundo domingo"); si el mes no tiene 5.º, el último
      const m = new Date(d0.getFullYear(), d0.getMonth() + i, 1);
      let primero = 1 + ((dia - m.getDay() + 7) % 7);
      let dd = primero + (semanaDelMes - 1) * 7;
      const diasMes = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
      while (dd > diasMes) dd -= 7;
      f = new Date(m.getFullYear(), m.getMonth(), dd);
    } else f = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + i * (cada === "2s" ? 14 : 7));
    out.push(`${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(f.getDate()).padStart(2, "0")}`);
  }
  return out;
}
const ORDINAL = ["primer", "segundo", "tercer", "cuarto", "quinto"];
function pintarRepetir() {
  const cada = formE.repetir.value;
  $("vecesL").hidden = $("mismoEqL").hidden = !cada;
  const info = $("repetirInfo");
  if (!cada || !formE.fecha.value) { info.hidden = true; return; }
  const veces = Math.max(2, Math.min(26, +formE.veces.value || 8));
  const fs = fechasSerie(formE.fecha.value, cada, veces);
  const d0 = fechaDe(formE.fecha.value);
  const como = cada === "mes" ? `el ${ORDINAL[Math.ceil(d0.getDate() / 7) - 1]} ${DIAS[d0.getDay()]} de cada mes` : cada === "2s" ? `cada 2 semanas, los ${DIAS[d0.getDay()]}` : `todos los ${DIAS[d0.getDay()]}`;
  info.textContent = `Se crearán ${veces} eventos, ${como}, hasta el ${fechaLarga(fs[fs.length - 1])}. La cadena se pone solo en el primero.`;
  info.hidden = false;
}
formE.addEventListener("input", (e) => { if (["repetir", "veces", "fecha"].includes(e.target.name)) pintarRepetir(); });
function preguntarSerie(titulo, texto) {
  return new Promise((ok) => {
    $("serieTit").textContent = titulo; $("serieTxt").textContent = texto;
    const d = $("dlgSerie");
    const al = (e) => { const b = e.target.closest("[data-serie]"); if (!b) return; d.removeEventListener("click", al); d.close(); ok(b.dataset.serie || null); };
    d.addEventListener("click", al);
    d.addEventListener("cancel", () => { d.removeEventListener("click", al); ok(null); }, { once: true });
    d.showModal();
  });
}

formE.addEventListener("submit", async (e) => {
  e.preventDefault();
  const asignados = [...$("eventoEquipo").querySelectorAll("[data-asig]:checked")].map((c) => ({ uid: c.dataset.asig, rol: $("eventoEquipo").querySelector(`[data-asig-rol="${c.dataset.asig}"]`).value }));
  const datos = {
    tipo: formE.tipo.value, titulo: formE.titulo.value.trim(), fecha: formE.fecha.value, hora: formE.hora.value,
    lugar: formE.lugar.value.trim(), cadenaId: formE.cadenaId.value, notas: formE.notas.value.trim(), asignados, actualizado: serverTimestamp()
  };
  try {
    const ev0 = editandoEvento && eventos.find((x) => x.id === editandoEvento);
    if (ev0?.serie && eventos.some((x) => x.serie === ev0.serie && x.fecha > ev0.fecha)) {
      const r = await preguntarSerie("Este evento se repite", "¿Cambiar solo este o también los siguientes? En los siguientes se cambian el tipo, nombre, hora, lugar y notas; su fecha, equipo y cadena no cambian.");
      if (!r) return;
      const b = writeBatch(db);
      b.update(doc(db, "eventos", ev0.id), datos);
      if (r === "todos") {
        const comun = { tipo: datos.tipo, titulo: datos.titulo, hora: datos.hora, lugar: datos.lugar, notas: datos.notas, actualizado: serverTimestamp() };
        for (const x of eventos.filter((x) => x.serie === ev0.serie && x.fecha > ev0.fecha)) b.update(doc(db, "eventos", x.id), comun);
      }
      await b.commit();
      $("dlgEvento").close(); aviso(r === "todos" ? "Se cambiaron este y los siguientes" : "Evento actualizado");
      return;
    }
    if (editandoEvento) await updateDoc(doc(db, "eventos", editandoEvento), datos);
    else if (formE.repetir.value) {
      const veces = Math.max(2, Math.min(26, +formE.veces.value || 8));
      const fs = fechasSerie(datos.fecha, formE.repetir.value, veces);
      const serie = "s" + Date.now().toString(36);
      const b = writeBatch(db);
      fs.forEach((f, i) => b.set(doc(collection(db, "eventos")), { ...datos, fecha: f, serie, cadenaId: i === 0 ? datos.cadenaId : "",
        asignados: i === 0 || formE.mismoEquipo.checked ? datos.asignados : [], respuestas: {}, creadoPor: user.uid, creado: serverTimestamp() }));
      await b.commit();
      $("dlgEvento").close();
      aviso(`Se crearon ${fs.length} eventos, hasta el ${fechaLarga(fs[fs.length - 1])}`);
      return;
    }
    else await addDoc(collection(db, "eventos"), { ...datos, respuestas: {}, creadoPor: user.uid, creado: serverTimestamp() });
    $("dlgEvento").close();
    aviso(editandoEvento ? "Evento actualizado" : "Evento creado");
  } catch (err) { fallo(err); }
});
$("btnBorrarEvento").onclick = async () => {
  const ev0 = eventos.find((x) => x.id === editandoEvento);
  const sig = ev0?.serie ? eventos.filter((x) => x.serie === ev0.serie && x.fecha > ev0.fecha) : [];
  if (sig.length) {
    const r = await preguntarSerie("Borrar un evento que se repite", `¿Borrar solo este o también los ${sig.length} siguientes? Quedan 30 días en la papelera.`);
    if (!r) return;
    $("dlgEvento").close();
    try { for (const x of [ev0, ...(r === "todos" ? sig : [])]) await aPapelera("evento", x, `${x.titulo || "Evento"} (${fechaLarga(x.fecha)})`); aviso(r === "todos" ? `Se borraron ${sig.length + 1} eventos` : "Evento borrado"); }
    catch (e) { fallo(e); }
    return;
  }
  if (!await preguntar("¿Borrar este evento de la agenda? Queda 30 días en la papelera.")) return;
  try { const ev = eventos.find((x) => x.id === editandoEvento); $("dlgEvento").close(); await aPapelera("evento", ev, `${ev.titulo || "Evento"} (${fechaLarga(ev.fecha)})`); } catch (e) { fallo(e); }
};
// Al elegir el tipo, sugerir nombre
formE.addEventListener("change", (e) => {
  if (e.target.name === "fecha") marcarNoDisponibles();
  if (e.target.name === "tipo" && !formE.titulo.value) formE.titulo.value = e.target.value === "Ensayo" ? "Ensayo de alabanza" : e.target.value === "Culto" ? "Culto" : "";
});

function textoEvento(ev) {
  const cad = cadenaPorId(ev.cadenaId);
  const can = cad ? (cad.bloques || []).filter((b) => b.t === "c").map((b, i) => { const c = porId(b.id); return c ? `${i + 1}. ${c.titulo}${c.tono && veAcordes() ? ` (${tonoTranspuesto(c.tono, semisBloque(b, cad), notacion)})` : ""}` : null; }).filter(Boolean) : [];
  const eq = (ev.asignados || []).map((a) => `• ${miembroPorId(a.uid)?.nombre || "Alguien"}: ${a.rol}`);
  return [`*${ev.titulo}*`, `${fechaLarga(ev.fecha)}${ev.hora ? ", " + hora12(ev.hora) : ""}`, ev.lugar, ev.notas, can.length ? `\nCanciones:\n${can.join("\n")}` : "", eq.length ? `\nEquipo:\n${eq.join("\n")}` : ""].filter(Boolean).join("\n");
}
async function compartirEvento(ev) {
  const t = textoEvento(ev);
  try {
    if (navigator.share) await navigator.share({ title: ev.titulo, text: t });
    else { await navigator.clipboard.writeText(t); aviso("Copiado. Pégalo en WhatsApp"); }
  } catch (e) { if (e?.name !== "AbortError") aviso("No se pudo compartir"); }
}
function descargarIcs(ev) {
  const f = ev.fecha.replace(/-/g, "");
  const [H, M] = (ev.hora || "00:00").split(":").map(Number);
  const ini = ev.hora ? `DTSTART:${f}T${String(H).padStart(2, "0")}${String(M).padStart(2, "0")}00` : `DTSTART;VALUE=DATE:${f}`;
  const fin = ev.hora ? `DTEND:${f}T${String((H + 2) % 24).padStart(2, "0")}${String(M).padStart(2, "0")}00` : "";
  const limpio = (s) => String(s || "").replace(/[\\,;]/g, (c) => "\\" + c).replace(/\n/g, "\\n");
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//GDA//Alabanza//ES", "BEGIN:VEVENT",
    `UID:${ev.id}@gda`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`, ini, fin,
    `SUMMARY:${limpio(ev.titulo)}`, `LOCATION:${limpio(ev.lugar)}`, `DESCRIPTION:${limpio(textoEvento(ev))}`,
    "END:VEVENT", "END:VCALENDAR"].filter(Boolean).join("\r\n");
  bajar(new Blob([ics], { type: "text/calendar" }), slug(ev.titulo) + ".ics");
}

// ---------- Equipo ----------
function filaMiembro(m) {
  return `<button class="miembro" data-miembro="${m.id}" ${esDirector() || m.id === user.uid ? "" : "disabled"}>
    ${avHTML(m)}
    <span class="info"><strong>${esc(m.nombre)}${m.id === user.uid ? " (tú)" : ""}</strong>${esDirector() && m.email ? `<span class="meta">${esc(usuarioDe(m.email))}</span>` : ""}
      <span class="instr">${(m.instrumentos || []).map((i) => `<span>${esc(i)}</span>`).join("") || `<span class="meta">Sin instrumento indicado</span>`}</span></span>
    <span class="badge ${m.rol === "corista" ? "corista" : m.rol === "multimedia" ? "multimedia" : m.rol === "director" ? "" : "musico"}">${ROLES[m.rol] || "Músico"}</span>
  </button>`;
}
function pintarEquipo() {
  const pend = miembros.filter((m) => m.rol === "pendiente");
  const act = miembros.filter((m) => m.rol !== "pendiente");
  $("equipo").innerHTML = `
    <div class="tools"><p class="meta">${act.length} ${act.length === 1 ? "persona" : "personas"} en el ministerio.</p><span class="tools-acc">${esDirector() ? `<button id="btnCrearUsuario" class="principal">Crear usuario</button>` : ""}${menuMas(`${esDirector() ? `<button id="btnReportes" role="menuitem">Reportes</button>` : ""}<button id="btnInvitar" role="menuitem">Compartir enlace de la app</button>`, "Más opciones del equipo", { texto: true })}</span></div>
    ${esDirector() && pend.length ? `<h2 class="sec-t">Piden entrar</h2><div class="lista">${pend.map((m) => `
      <div class="miembro pend">${avHTML(m)}
        <span class="info"><strong>${esc(m.nombre)}</strong><span class="meta">${esc(usuarioDe(m.email))}</span>
        <span class="instr">${(m.instrumentos || []).map((i) => `<span>${esc(i)}</span>`).join("")}</span></span>
        <span class="pend-acc"><button data-aprobar="${m.id}" data-r="musico" class="principal">Aprobar como músico</button><button data-aprobar="${m.id}" data-r="corista">Como corista</button><button data-aprobar="${m.id}" data-r="multimedia">Como multimedia</button><button data-rechazar="${m.id}" class="suave">Rechazar</button></span></div>`).join("")}</div>` : ""}
    <h2 class="sec-t">Equipo</h2>
    <div class="lista">${act.map(filaMiembro).join("")}</div>`;
}
$("equipo").addEventListener("click", async (e) => {
  const t = e.target;
  if (t.id === "btnCrearUsuario") return abrirCrearUsuario();
  if (t.id === "btnReportes") return abrirReportes();
  if (t.id === "btnInvitar") {
    const txt = `App del ministerio de alabanza ${ministerio?.nombre || "GDA"}: ${location.origin + location.pathname}\nEntra con el usuario y la contraseña que te dio el administrador.`;
    try { if (navigator.share) await navigator.share({ title: "Equipo de alabanza", text: txt }); else { await navigator.clipboard.writeText(txt); aviso("Invitación copiada. Pégala en WhatsApp"); } }
    catch (err) { if (err?.name !== "AbortError") aviso("No se pudo compartir"); }
    return;
  }
  const ap = t.closest("[data-aprobar]")?.dataset.aprobar;
  if (ap) { try { await updateDoc(doc(db, "usuarios", ap), { rol: t.closest("[data-aprobar]").dataset.r }); aviso("Aprobado"); } catch (err) { fallo(err); } return; }
  const re = t.closest("[data-rechazar]")?.dataset.rechazar;
  if (re) { if (await preguntar("¿Rechazar esta solicitud?")) try { await deleteDoc(doc(db, "usuarios", re)); } catch (err) { fallo(err); } return; }
  const m = t.closest("[data-miembro]")?.dataset.miembro;
  if (m) m === user.uid ? abrirPerfil() : abrirMiembro(m);
});

// Selector de instrumentos (botones que se activan)
function pintarInstrSel(cont, sel, alCambiar) {
  const set = new Set(sel);
  const pintar = () => (cont.innerHTML = INSTRUMENTOS.map((i) => `<button type="button" class="chip ${set.has(i) ? "on" : ""}" aria-pressed="${set.has(i)}" data-ins="${esc(i)}">${esc(i)}</button>`).join(""));
  cont.onclick = (e) => {
    const i = e.target.closest("[data-ins]")?.dataset.ins;
    if (!i) return;
    set.has(i) ? set.delete(i) : set.add(i);
    pintar();
    alCambiar?.([...set]);
  };
  pintar();
  return () => INSTRUMENTOS.filter((i) => set.has(i));
}

let miembroEdit = null, instrMiembro = null;
function abrirMiembro(id) {
  const m = miembroPorId(id);
  miembroEdit = id;
  $("miembroNombre").textContent = m.nombre;
  $("miembroCorreo").textContent = m.email ? "Usuario: " + usuarioDe(m.email) : "";
  $("formMiembro").rol.value = m.rol === "miembro" ? "musico" : m.rol;
  const propio = id === user.uid || id === ministerio?.dueno;
  $("btnClaveMiembro").hidden = propio || !m.email;
  $("btnClaveMiembro").textContent = esUsuarioSimple(m.email) ? "Nueva contraseña" : "Enviar correo para nueva contraseña";
  instrMiembro = pintarInstrSel($("miembroInstr"), m.instrumentos || []);
  $("dlgMiembro").showModal();
}
$("formMiembro").addEventListener("submit", async (e) => {
  e.preventDefault();
  try { await updateDoc(doc(db, "usuarios", miembroEdit), { rol: e.target.rol.value, instrumentos: instrMiembro() }); $("dlgMiembro").close(); aviso("Cambios guardados"); }
  catch (err) { fallo(err); }
});
$("btnQuitarMiembro").onclick = async () => {
  const m = miembroPorId(miembroEdit);
  if (!await preguntar(`¿Quitar a ${m.nombre} del equipo? Ya no podrá entrar a la app.`)) return;
  try { await deleteDoc(doc(db, "usuarios", miembroEdit)); $("dlgMiembro").close(); aviso("Quitado del equipo"); } catch (err) { fallo(err); }
};

// Nueva contraseña para alguien que la perdió (solo administrador).
// Firebase no deja cambiar la clave de otra persona desde la app, así que se crea un acceso nuevo
// con el mismo usuario y se le pasan su perfil y sus turnos. El acceso viejo deja de funcionar.
$("btnClaveMiembro").onclick = async () => {
  const m = miembroPorId(miembroEdit);
  if (!m?.email) return;
  if (!esUsuarioSimple(m.email)) {
    if (!await preguntar(`Se enviará un correo a ${m.email} para que ${m.nombre} escriba su contraseña nueva. ¿Enviarlo?`)) return;
    try { await sendPasswordResetEmail(auth, m.email); aviso("Correo enviado a " + m.email); } catch (err) { aviso(MSG_AUTH[err?.code] || "No se pudo enviar el correo."); }
    return;
  }
  const base = usuarioDe(m.email);
  if (!await preguntar(`¿Darle una contraseña nueva a ${m.nombre}?\n\nSeguirá entrando con el usuario "${base}". La contraseña anterior dejará de funcionar. Conserva su permiso, instrumentos, foto y turnos; sus notas personales en las canciones no se pasan.`)) return;
  const btn = $("btnClaveMiembro");
  btn.disabled = true; btn.textContent = "Creando…";
  const clave = claveNueva();
  const email = `${base}+r${Date.now().toString(36)}@${DOMINIO_USUARIOS}`;
  try {
    const altas = conexionAltas();
    const r = await createUserWithEmailAndPassword(altas, email, clave);
    const nuevo = r.user.uid, viejo = m.id;
    const { id: _quitar, ...datos } = m;
    const b = writeBatch(db);
    b.set(doc(db, "usuarios", nuevo), { ...datos, email, reemplaza: viejo, actualizado: serverTimestamp() });
    b.update(doc(db, "usuarios", viejo), { rol: "reemplazado", reemplazadoPor: nuevo });
    b.set(doc(db, "accesos", base), { email, uid: nuevo, actualizado: serverTimestamp() });
    // Sus turnos y respuestas en la agenda pasan al acceso nuevo
    for (const ev of eventos) {
      const tiene = (ev.asignados || []).some((a) => a.uid === viejo);
      const resp = ev.respuestas && viejo in ev.respuestas;
      if (!tiene && !resp) continue;
      const cambios = {};
      if (tiene) cambios.asignados = ev.asignados.map((a) => a.uid === viejo ? { ...a, uid: nuevo } : a);
      if (resp) { const rr = { ...ev.respuestas }; rr[nuevo] = rr[viejo]; delete rr[viejo]; cambios.respuestas = rr; }
      b.update(doc(db, "eventos", ev.id), cambios);
    }
    if ((envivo?.ayudantes || []).includes(viejo)) b.update(doc(db, "salas", SALA_ID), { ayudantes: [...envivo.ayudantes.filter((x) => x !== viejo), nuevo] });
    await b.commit();
    await signOut(altas);
    $("dlgMiembro").close();
    $("credTitulo").textContent = "Contraseña nueva";
    $("credTexto").textContent = `${ministerio?.nombre || "GDA"} · App de alabanza\n${location.origin + location.pathname}\n\nUsuario: ${base}\nContraseña nueva: ${clave}`;
    $("dlgCredenciales").showModal();
  } catch (err) {
    console.error(err);
    aviso(err?.code === "permission-denied" ? "Falta publicar las reglas nuevas de Firestore (mira el LEEME)." : MSG_AUTH[err?.code] || "No se pudo crear la contraseña nueva.");
  } finally { btn.disabled = false; btn.textContent = "Nueva contraseña"; }
};

// Crear usuarios con contraseña (solo administrador)
let instrCrear = null;
const formU = $("formCrearUsuario");
const AYUDA_ROL = {
  musico: "Verá las letras con acordes, podrá cambiar el tono para tocar y confirmar su asistencia.",
  corista: "Verá solo las letras, sin acordes, y podrá confirmar su asistencia.",
  multimedia: "Verá las letras (sin acordes) y las cadenas para proyectarlas en Refugio Show. También puede entrar a Refugio Show con esta cuenta.",
  director: "Podrá hacer todo lo que haces tú: canciones, cadenas, agenda y usuarios."
};
const claveNueva = () => { const c = "abcdefghjkmnpqrstuvwxyz23456789"; return Array.from(crypto.getRandomValues(new Uint32Array(8)), (n) => c[n % c.length]).join(""); };
function abrirCrearUsuario() {
  formU.reset();
  formU.clave.value = claveNueva();
  $("rolAyuda").textContent = AYUDA_ROL.musico;
  instrCrear = pintarInstrSel($("crearInstr"), []);
  $("dlgCrearUsuario").showModal();
}
$("btnGenClave").onclick = () => (formU.clave.value = claveNueva());
formU.addEventListener("change", (e) => {
  if (e.target.name !== "rol") return;
  $("rolAyuda").textContent = AYUDA_ROL[e.target.value];
  if (e.target.value === "corista" && !instrCrear().length) instrCrear = pintarInstrSel($("crearInstr"), ["Coros"]);
});
formU.addEventListener("submit", async (e) => {
  e.preventDefault();
  const nombre = formU.nombre.value.trim(), entrada = formU.usuario.value.trim(), clave = formU.clave.value, rol = formU.rol.value;
  const email = aCorreo(entrada);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.startsWith("@")) return aviso("Escribe un usuario válido (letras, números, punto o guion)");
  const btn = $("btnCrearUsuarioOk");
  btn.disabled = true; btn.textContent = "Creando…";
  try {
    const altas = conexionAltas();
    const r = await createUserWithEmailAndPassword(altas, email, clave);
    await setDoc(doc(db, "usuarios", r.user.uid), {
      nombre, email, foto: "", rol, instrumentos: instrCrear().length ? instrCrear() : rol === "corista" ? ["Coros"] : [],
      creadoPor: user.uid, creado: serverTimestamp()
    });
    await signOut(altas);
    $("dlgCrearUsuario").close();
    $("credTitulo").textContent = "Usuario creado";
    $("credTexto").textContent = `${ministerio?.nombre || "GDA"} · App de alabanza\n${location.origin + location.pathname}\n\nUsuario: ${usuarioDe(email)}\nContraseña: ${clave}\nRol: ${ROLES[rol]}`;
    $("dlgCredenciales").showModal();
  } catch (err) {
    console.error(err);
    aviso(MSG_AUTH[err?.code] || (err?.code === "permission-denied" ? "Falta publicar las reglas nuevas de Firestore (mira el LEEME)." : "No se pudo crear el usuario."));
  } finally { btn.disabled = false; btn.textContent = "Crear usuario"; }
});
$("btnCompartirCred").onclick = async () => {
  const t = $("credTexto").textContent;
  try {
    if (navigator.share) await navigator.share({ text: t });
    else { await navigator.clipboard.writeText(t); aviso("Copiado. Pégalo en WhatsApp"); }
  } catch (e) { if (e?.name !== "AbortError") aviso("No se pudo compartir"); }
};

// ---------- Guía de bienvenida (una vez por persona y rol) ----------
function pasosGuia() {
  const rol = perfil?.rol;
  const comunes = [
    { t: "Bienvenido al ministerio", d: `Aquí están las canciones, las cadenas de cada culto y la agenda de ${esc(ministerio?.nombre || "GDA")}.`, i: "⌂" },
    { t: "Tus turnos", d: "En <b>Inicio</b> ves el próximo culto o ensayo, qué te toca y sus canciones. Toca <b>Confirmo</b> o <b>No puedo</b> para que el director sepa.", i: "✓" },
    { t: "En vivo", d: "Cuando el director empieza, el botón <b>En vivo</b> se pone rojo. Tócalo y la hoja te sigue sola: se ilumina la parte que se está cantando.", i: "●" },
    { t: "Chat del En vivo", d: "Con el botón de mensaje puedes escribir al equipo, mandar avisos rápidos o <b>sugerir una canción</b>.", i: "💬" }
  ];
  const porRol = {
    multimedia: { t: "Para multimedia", d: "Ves las letras y las cadenas sin acordes. Con esta misma cuenta entras a <b>Refugio Show</b> → <b>Cadena de GDA</b> para traer la cadena del culto a la pantalla.", i: "▣" },
    corista: { t: "Para coristas", d: "Verás solo las letras, grandes y claras. Usa <b>Ensayar</b> en cualquier canción para practicar en casa; con <b>Desplazar → Según BPM</b> la letra avanza sola.", i: "♪" },
    musico: { t: "Para músicos", d: "Cambia el tono con <b>−/+</b>, pon tu <b>Capo</b> y oculta o muestra los acordes. Esos cambios son solo en tu teléfono. Con <b>♩</b> suena el metrónomo.", i: "♫" },
    miembro: null,
    director: { t: "Para administradores", d: "Crea usuarios en <b>Equipo</b>, arma <b>Cadenas</b> y programa la <b>Agenda</b>. En vivo, toca las partes o desplázate y todos te siguen; en la pestaña <b>Equipo</b> ves quién está conectado y das permiso a un ayudante.", i: "★" }
  };
  const extra = porRol[rol] || porRol.musico;
  return [...comunes.slice(0, 3), extra, comunes[3]].filter(Boolean);
}
let guiaIdx = 0;
function mostrarGuia() {
  guiaIdx = 0; pintarGuia();
  if (!$("dlgGuia").open) $("dlgGuia").showModal();
}
function pintarGuia() {
  const ps = pasosGuia(), p = ps[guiaIdx];
  $("guiaPaso").innerHTML = `<div class="guia-ico" aria-hidden="true">${p.i}</div><h2>${p.t}</h2><p>${p.d}</p>`;
  $("guiaPuntos").innerHTML = ps.map((_, i) => `<i class="${i === guiaIdx ? "on" : ""}"></i>`).join("");
  $("guiaSig").textContent = guiaIdx === ps.length - 1 ? "Empezar" : "Siguiente";
  $("guiaSaltar").hidden = guiaIdx === ps.length - 1;
}
function cerrarGuia() { guardar(`gda_guia_${perfil?.rol}`, 1); $("dlgGuia").close(); }
$("guiaSig").onclick = () => { if (guiaIdx < pasosGuia().length - 1) { guiaIdx++; pintarGuia(); } else cerrarGuia(); };
$("guiaSaltar").onclick = cerrarGuia;
$("btnGuia").onclick = () => { $("dlgPerfil").close(); mostrarGuia(); };

// ---------- Apariencia (clara / oscura) ----------
let tema = leer("gda_tema", "auto");
const ESTILOS = ["clasico", "escenario", "suave", "color"];
let estilo = leer("gda_estilo", "clasico");
function aplicarTema(est = estilo, tm = tema) {
  if (!ESTILOS.includes(est)) est = "clasico";
  const oscuro = est === "escenario" || tm === "oscuro" || (tm === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  const r = document.documentElement;
  r.dataset.tema = oscuro ? "oscuro" : "claro";
  r.dataset.estilo = est;
  const barra = { clasico: oscuro ? "#0b1020" : "#1d2b53", escenario: "#0e1222", suave: oscuro ? "#0f1020" : "#f3f4fa", color: getComputedStyle(r).getPropertyValue("--banda").trim() || "#2b1d63" };
  document.querySelector('meta[name="theme-color"]').content = barra[est];
}
// El estilo elegido viaja con la cuenta: si entra en otro teléfono, se ve igual
function estiloDesdePerfil() {
  if (perfil?.estilo && ESTILOS.includes(perfil.estilo) && perfil.estilo !== estilo) { estilo = perfil.estilo; guardar("gda_estilo", estilo); aplicarTema(); }
}
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", aplicarTema);
aplicarTema();

// ---------- Perfil ----------
let instrPerfil = null;
const formP = $("formPerfil");
function abrirPerfil() {
  formP.nombre.value = perfil.nombre || "";
  fotoNueva = undefined;
  pintarFotoPerfil(perfil.foto || "");
  const [cm, cd] = (perfil.cumple || "-").split("-");
  formP.cumpleMes.value = cm ? String(+cm) : ""; formP.cumpleDia.value = cd ? String(+cd) : "";
  formP.notacion.value = notacion;
  formP.tema.value = tema;
  formP.estilo.value = estilo;
  $("lblTema").hidden = estilo === "escenario";
  $("lblAvisos").hidden = !avisosDisponibles();
  formP.avisos.checked = avisosActivos();
  formP.ministerio.value = ministerio?.nombre || "";
  formP.color.value = ministerio?.color || "#1d2b53";
  if (formP.rapidos) formP.rapidos.value = rapidosDe().join("\n");
  logoNuevo = undefined;
  $("vistaLogo").hidden = !ministerio?.logo; if (ministerio?.logo) $("vistaLogo").src = ministerio.logo;
  $("btnClave").hidden = !(auth.currentUser?.providerData || []).some((p) => p.providerId === "password");
  $("perfilCorreo").textContent = `${usuarioDe(user.email || "")} · ${ROLES[perfil.rol] || ""}`;
  instrPerfil = pintarInstrSel($("perfilInstr"), perfil.instrumentos || []);
  $("dlgPerfil").showModal();
}
$("btnPerfil").onclick = abrirPerfil;
// Foto de perfil: se recorta en cuadro y se reduce a 192 px para guardarla en el perfil
let fotoNueva;
function pintarFotoPerfil(src) {
  const v = $("perfilFoto");
  v.style.background = colorDe(formP.nombre.value || perfil?.nombre || "");
  v.innerHTML = src ? `<img src="${esc(src)}" alt="" referrerpolicy="no-referrer">` : esc(iniciales(formP.nombre.value || perfil?.nombre));
  $("btnQuitarFoto").hidden = !src;
}
$("btnFoto").onclick = () => $("archivoFoto").click();
$("btnQuitarFoto").onclick = () => { fotoNueva = ""; pintarFotoPerfil(""); };
$("archivoFoto").addEventListener("change", async (e) => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  try {
    const img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = URL.createObjectURL(f); });
    const lado = Math.min(img.naturalWidth, img.naturalHeight), T = 192;
    const c = document.createElement("canvas"); c.width = c.height = T;
    c.getContext("2d").drawImage(img, (img.naturalWidth - lado) / 2, (img.naturalHeight - lado) / 2, lado, lado, 0, 0, T, T);
    fotoNueva = c.toDataURL("image/jpeg", 0.82);
    URL.revokeObjectURL(img.src);
    pintarFotoPerfil(fotoNueva);
  } catch (err) { fallo(err, "No se pudo leer esa imagen. Prueba con otra foto."); }
});
$("btnPapelera").onclick = () => { $("dlgPerfil").close(); abrirPapelera(); };
$("btnErrores").onclick = () => { $("dlgPerfil").close(); abrirErrores(); };
$("btnClave").onclick = () => { $("dlgPerfil").close(); $("claveErr").textContent = ""; $("dlgClave").showModal(); };
$("formClave").addEventListener("submit", cambiarClave);
$("estilos").addEventListener("change", () => { $("lblTema").hidden = formP.estilo.value === "escenario"; aplicarTema(formP.estilo.value, formP.tema.value); });
formP.tema.addEventListener("change", () => aplicarTema(formP.estilo.value, formP.tema.value));
$("dlgPerfil").addEventListener("close", () => aplicarTema());
$("btnRespaldo").onclick = async () => {
  try { await cargarAntiguos(); } catch { return; }
  const datos = armarRespaldo({ ministerio, canciones, cadenas, eventos, miembros });
  datos.acordesCadenas = Object.fromEntries([...letrasConAcordes].filter(([k]) => k.startsWith("cad_")));
  bajar(new Blob([JSON.stringify(datos, null, 1)], { type: "application/json" }), `gda-copia-${hoyISO()}.json`);
  aviso(`Copia descargada: ${canciones.length} canciones, ${cadenas.length} cadenas, ${eventos.length} eventos`);
};
$("btnRestaurar").onclick = () => $("archivoRespaldo").click();
$("archivoRespaldo").addEventListener("change", async (e) => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  try {
    const d = leerRespaldo(await f.text());
    if (!await preguntar(`Restaurar la copia del ${new Date(d.fecha).toLocaleDateString("es")}: ${d.canciones.length} canciones, ${(d.cadenas || []).length} cadenas y ${(d.eventos || []).length} eventos.\n\nLo que tenga el mismo nombre interno se reemplaza; lo demás no se toca. ¿Continuar?`)) return;
    const sinFechas = (o) => { const { id, creado, actualizado, ...r } = o; return r; };
    const todo = [
      ...d.canciones.map((c) => ["c", c]),
      ...(d.cadenas || []).map((c) => ["k", c]),
      ...(d.eventos || []).map((c) => ["e", c]),
      ...Object.entries(d.acordesCadenas || {}).map(([id, letra]) => ["a", { id, letra }])
    ];
    for (let i = 0; i < todo.length; i += 150) {
      const b = writeBatch(db);
      for (const [t, o] of todo.slice(i, i + 150)) {
        if (t === "c") escribirCancion(b, doc(db, "canciones", o.id), { ...sinFechas(o), actualizado: serverTimestamp() }, true);
        if (t === "k") b.set(doc(db, "cadenas", o.id), { ...sinFechas(o), actualizado: serverTimestamp() });
        if (t === "a") b.set(doc(db, "acordes", o.id), { letra: o.letra });
        if (t === "e") b.set(doc(db, "eventos", o.id), { ...sinFechas(o), respuestas: o.respuestas || {}, actualizado: serverTimestamp() });
      }
      await b.commit();
    }
    aviso("Copia restaurada");
  } catch (err) { fallo(err, err.message?.includes("copia") ? err.message : "No se pudo restaurar la copia."); }
});
formP.addEventListener("submit", async (e) => {
  e.preventDefault();
  notacion = formP.notacion.value; guardar("gda_notacion", notacion);
  tema = formP.tema.value; guardar("gda_tema", tema);
  const estiloNuevo = formP.estilo.value !== estilo;
  estilo = formP.estilo.value; guardar("gda_estilo", estilo); aplicarTema();
  if (formP.avisos.checked !== avisosActivos()) { const ok = await activarAvisos(formP.avisos.checked); if (formP.avisos.checked && !ok) aviso("El teléfono no dio permiso para avisos. Actívalo en los ajustes del navegador."); }
  try {
    const mesC = +formP.cumpleMes.value, diaC = +formP.cumpleDia.value;
    const cumple = mesC && diaC ? `${String(mesC).padStart(2, "0")}-${String(diaC).padStart(2, "0")}` : "";
    await updateDoc(doc(db, "usuarios", user.uid), {
      nombre: formP.nombre.value.trim(), instrumentos: instrPerfil(),
      ...(estiloNuevo || perfil.estilo !== estilo ? { estilo } : {}),
      ...(fotoNueva !== undefined ? { foto: fotoNueva } : {}),
      ...(cumple !== (perfil.cumple || "") ? { cumple } : {})
    });
    if (esDirector()) {
      const cambios = {};
      if (formP.ministerio.value.trim() && formP.ministerio.value.trim() !== ministerio?.nombre) cambios.nombre = formP.ministerio.value.trim();
      if (formP.color.value !== (ministerio?.color || "#1d2b53")) cambios.color = formP.color.value;
      if (logoNuevo !== undefined) cambios.logo = logoNuevo;
      const rap = !formP.rapidos ? rapidosDe() : [...new Set(formP.rapidos.value.split("\n").map((x) => x.trim().slice(0, 60)).filter(Boolean))].slice(0, 12);
      if (rap.join("\n") !== rapidosDe().join("\n")) cambios.rapidos = rap;
      if (Object.keys(cambios).length) {
        await updateDoc(doc(db, "config", "ministerio"), cambios);
        ministerio = { ...ministerio, ...cambios };
        pintarMinisterio(); pintarRapidos();
      }
    }
    $("dlgPerfil").close();
    aviso("Perfil guardado");
    pintarTodo();
  } catch (err) { fallo(err); }
});
$("btnSalir").onclick = async () => { if (await preguntar("¿Cerrar sesión en este dispositivo?", { si: "Cerrar sesión" })) { $("dlgPerfil").close(); salirSala(); signOut(auth); } };


// ---------- Material de ensayo: varios enlaces por canción y video de YouTube dentro de la app ----------
const TIPOS_ENLACE = { original: "Video original", tutorial: "Tutorial", pista: "Pista sin voz", voces: "Voces / coros", otro: "Otro" };
function enlacesDe(c) {
  const l = Array.isArray(c?.enlaces) ? c.enlaces.filter((x) => x?.url) : [];
  if (!l.length && c?.youtube) return [{ tipo: "original", url: c.youtube }];
  return l;
}
function idYoutube(url) {
  const m = String(url || "").match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/);
  return m ? m[1] : "";
}
function pintarEdEnlaces(lista) {
  $("edEnlaces").innerHTML = lista.map((x, i) => `<div class="ed-enlace">
      <select data-en-tipo aria-label="Tipo de enlace">${Object.entries(TIPOS_ENLACE).map(([k, v]) => `<option value="${k}" ${k === x.tipo ? "selected" : ""}>${v}</option>`).join("")}</select>
      <input data-en-url type="url" maxlength="300" placeholder="https://youtube.com/…" value="${esc(x.url || "")}" aria-label="Enlace">
      <button type="button" class="ib suave" data-en-quitar="${i}" aria-label="Quitar enlace">${ico("cerrar")}</button></div>`).join("") || `<p class="hint">Aún no hay enlaces. Agrega el video original, un tutorial o una pista.</p>`;
}
const leerEdEnlaces = () => [...$("edEnlaces").querySelectorAll(".ed-enlace")].map((d) => ({ tipo: d.querySelector("[data-en-tipo]").value, url: d.querySelector("[data-en-url]").value.trim() })).filter((x) => /^https?:\/\//i.test(x.url)).slice(0, 8);
$("btnAddEnlace").onclick = () => { const l = [...$("edEnlaces").querySelectorAll(".ed-enlace")].map((d) => ({ tipo: d.querySelector("[data-en-tipo]").value, url: d.querySelector("[data-en-url]").value })); l.push({ tipo: l.length ? "tutorial" : "original", url: "" }); pintarEdEnlaces(l); $("edEnlaces").querySelector(".ed-enlace:last-child [data-en-url]")?.focus(); };
$("edEnlaces").addEventListener("click", (e) => {
  const b = e.target.closest("[data-en-quitar]"); if (!b) return;
  const l = [...$("edEnlaces").querySelectorAll(".ed-enlace")].map((d) => ({ tipo: d.querySelector("[data-en-tipo]").value, url: d.querySelector("[data-en-url]").value }));
  l.splice(+b.dataset.enQuitar, 1); pintarEdEnlaces(l);
});
function abrirMaterial(c) {
  const l = enlacesDe(c);
  $("matTit").textContent = c.titulo;
  $("matLista").innerHTML = l.map((x, i) => `<div class="mat-item"><div class="info"><strong>${esc(TIPOS_ENLACE[x.tipo] || "Enlace")}</strong><span class="meta">${esc(x.url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 60))}</span></div>
      ${idYoutube(x.url) ? `<button class="chico principal" data-mat-ver="${i}">Ver aquí</button>` : ""}<a class="btn chico" href="${esc(x.url)}" target="_blank" rel="noopener">Abrir</a></div>`).join("");
  $("matReproductor").hidden = true; $("matReproductor").innerHTML = "";
  $("matLista").onclick = (e) => {
    const b = e.target.closest("[data-mat-ver]"); if (!b) return;
    const id = idYoutube(l[+b.dataset.matVer].url);
    $("matReproductor").innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${id}?rel=0&playsinline=1&autoplay=1" title="Video de ensayo" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
    $("matReproductor").hidden = false;
  };
  $("dlgMaterial").showModal();
}
$("dlgMaterial").addEventListener("close", () => { $("matReproductor").innerHTML = ""; });
$("hojaMaterial").onclick = () => { const c = porId(hoja.id); if (c) abrirMaterial(c); };
$("escMaterial").onclick = (e) => { e.stopPropagation(); const s0 = cancionesDe(escena.cadId)[escena.idx]; if (s0) abrirMaterial(s0.c); };

// ---------- Notas personales por canción (solo las ve quien las escribe) ----------
$("hojaMiTono").onclick = () => {
  const c = porId(hoja.id); if (!c) return;
  const actual = perfil?.tonos?.[c.id] || (c.tono ? tonoTranspuesto(c.tono, hoja.semis, "ingles") : "");
  $("miTonoTit").textContent = `Mi tono en “${c.titulo}”`;
  $("miTonoSel").innerHTML = `<option value="">Elige un tono</option>` + TONOS.map((x) => `<option ${x === actual ? "selected" : ""}>${x}</option>`).join("");
  const otros = miembros.filter((m) => m.tonos?.[c.id] && m.id !== user.uid);
  $("miTonoEquipo").innerHTML = (c.tono ? `<p class="meta">Tono original: <b>${esc(c.tono)}</b></p>` : "")
    + (otros.length ? `<p class="lbl">Tonos del equipo</p><ul>${otros.map((m) => `<li>${avHTML(m, "mini-av")}${esc(m.nombre)} <b class="tono">${esc(m.tonos[c.id])}</b></li>`).join("")}</ul>` : "");
  $("miTonoQuitar").hidden = !perfil?.tonos?.[c.id];
  $("dlgMiTono").showModal();
};
async function guardarMiTono(tono) {
  const id = hoja.id;
  try {
    await updateDoc(doc(db, "usuarios", user.uid), { [`tonos.${id}`]: tono || deleteField() });
    $("dlgMiTono").close();
    const c = porId(id);
    if (tono && c?.tono) { hoja.semis = semisEntre(c.tono, tono) ?? hoja.semis; pintarHoja(); }
    aviso(tono ? `Guardado: cantas “${c?.titulo}” en ${tono}` : "Quitaste tu tono de esta canción");
  } catch (e) { fallo(e); }
}
$("formMiTono").addEventListener("submit", (e) => { e.preventDefault(); const v = $("miTonoSel").value; if (v) guardarMiTono(v); });
$("miTonoQuitar").onclick = () => guardarMiTono(null);

$("hojaNota").onclick = () => {
  const c = porId(hoja.id); if (!c) return;
  $("notaTit").textContent = c.titulo;
  $("formNota").texto.value = misNotas[c.id] || "";
  $("dlgNota").showModal();
};
$("formNota").addEventListener("submit", async (e) => {
  e.preventDefault();
  const t = e.target.texto.value.trim().slice(0, 500);
  const notas = { ...misNotas };
  if (t) notas[hoja.id] = t; else delete notas[hoja.id];
  try { await setDoc(doc(db, "notas", user.uid), { notas }); $("dlgNota").close(); aviso(t ? "Nota guardada. Solo tú la ves." : "Nota quitada"); } catch (err) { fallo(err); }
});

// ---------- Diagramas de acordes: toca un acorde para ver cómo se pone ----------
function abrirDiagrama(txt) {
  const a = leerAcorde(txt);
  if (!a) return;
  $("dgTit").textContent = a.texto;
  $("dgNotas").textContent = "Notas: " + notasDe(a).join(" · ") + (a.bajo !== null ? ` · bajo en ${nombreNota(a.bajo)}` : "");
  $("dgGuitarra").innerHTML = svgGuitarra(a);
  $("dgPiano").innerHTML = svgPiano(a);
  $("dlgDiagrama").showModal();
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("#hojaCuerpo .ac, #escHoja .ac");
  if (!b) return;
  if (b.closest("#escHoja") && sala?.rol === "dir" && !escena.siguiendo) return; // el director toca partes, no acordes
  abrirDiagrama(b.textContent);
});

// ---------- Disponibilidad: cada quien marca las fechas en que no puede servir ----------
let fechasND = new Set(), mesND = "";
function abrirMisFechas() {
  fechasND = new Set((perfil.noDisponible || []).filter((d) => d >= hoyISO()));
  mesND = hoyISO().slice(0, 7);
  pintarMisFechas();
  $("dlgFechas").showModal();
}
function pintarMisFechas() {
  const [Y, M] = mesND.split("-").map(Number);
  const dias = new Date(Y, M, 0).getDate(), hueco = (new Date(Y, M - 1, 1).getDay() + 6) % 7, hoy = hoyISO();
  let celdas = "";
  for (let i = 0; i < hueco; i++) celdas += "<span></span>";
  for (let d = 1; d <= dias; d++) {
    const iso = `${mesND}-${String(d).padStart(2, "0")}`;
    const ev = eventos.some((x) => x.fecha === iso);
    celdas += `<button type="button" class="cal-dia ${fechasND.has(iso) ? "nd" : ""} ${ev ? "con" : ""} ${iso < hoy ? "pasado" : ""}" data-nd="${iso}" ${iso < hoy ? "disabled" : ""} aria-pressed="${fechasND.has(iso)}">${d}</button>`;
  }
  $("fechasCal").innerHTML = `<div class="cal-cab"><button type="button" data-mnd="-1" class="ib" aria-label="Mes anterior">${ico("izq")}</button><strong>${MESES[M - 1]} ${Y}</strong><button type="button" data-mnd="1" class="ib" aria-label="Mes siguiente">${ico("der")}</button></div>
    <div class="cal-sem">${DIAS.map((x) => `<span>${x.slice(0, 1)}</span>`).join("")}</div><div class="cal-grid">${celdas}</div>`;
  $("fechasResumen").textContent = fechasND.size ? `${fechasND.size} ${fechasND.size === 1 ? "fecha marcada" : "fechas marcadas"}: ${[...fechasND].sort().slice(0, 6).map((d) => fechaLarga(d)).join(", ")}${fechasND.size > 6 ? "…" : ""}` : "No has marcado ninguna fecha.";
}
$("fechasCal").addEventListener("click", (e) => {
  const m = e.target.closest("[data-mnd]");
  if (m) { const [Y, M] = mesND.split("-").map(Number); const f = new Date(Y, M - 1 + +m.dataset.mnd, 1); mesND = `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}`; return pintarMisFechas(); }
  const d = e.target.closest("[data-nd]");
  if (d) { fechasND.has(d.dataset.nd) ? fechasND.delete(d.dataset.nd) : fechasND.add(d.dataset.nd); pintarMisFechas(); }
});
$("btnGuardarFechas").onclick = async () => {
  try { await updateDoc(doc(db, "usuarios", user.uid), { noDisponible: [...fechasND].sort() }); $("dlgFechas").close(); aviso("Fechas guardadas. El director las verá al armar los turnos."); } catch (e) { fallo(e); }
};
const noDisponibleEl = (m, fecha) => !!fecha && (m.noDisponible || []).includes(fecha);
// Sugerir equipo: un responsable por instrumento (hasta 3 en coros), entre quienes están disponibles
// y dando prioridad a quien ha servido menos en los últimos 4 meses
function sugerirEquipo() {
  const fecha = formE.fecha.value;
  if (!fecha) return aviso("Primero elige la fecha del evento");
  const desde = new Date(fechaDe(fecha) - 120 * 864e5).toISOString().slice(0, 10);
  const turnos = new Map();
  for (const ev of eventos) if (ev.id !== editandoEvento && ev.fecha >= desde && ev.fecha <= fecha) for (const a of ev.asignados || []) turnos.set(a.uid, (turnos.get(a.uid) || 0) + 1);
  const otrosMismoDia = new Set(eventos.filter((ev) => ev.id !== editandoEvento && ev.fecha === fecha).flatMap((ev) => (ev.asignados || []).map((a) => a.uid)));
  const cand = miembros.filter((m) => ["director", "musico", "miembro", "corista"].includes(m.rol) && !noDisponibleEl(m, fecha) && (m.instrumentos || []).length);
  const instr = [...new Set(cand.flatMap((m) => m.instrumentos))];
  const cupo = (i) => (i === "Coros" ? 3 : 1);
  instr.sort((a, b) => cand.filter((m) => m.instrumentos.includes(a)).length - cand.filter((m) => m.instrumentos.includes(b)).length);
  const usados = new Map();
  for (const i of instr) {
    const libres = cand.filter((m) => !usados.has(m.id) && m.instrumentos.includes(i))
      .sort((a, b) => (turnos.get(a.id) || 0) - (turnos.get(b.id) || 0) || (otrosMismoDia.has(a.id) - otrosMismoDia.has(b.id)) || (a.instrumentos.indexOf(i) - b.instrumentos.indexOf(i)));
    libres.slice(0, cupo(i)).forEach((m) => usados.set(m.id, i));
  }
  for (const m of miembros) {
    const chk = $("eventoEquipo").querySelector(`[data-asig="${m.id}"]`);
    if (!chk) continue;
    chk.checked = usados.has(m.id);
    if (usados.has(m.id)) $("eventoEquipo").querySelector(`[data-asig-rol="${m.id}"]`).value = usados.get(m.id);
  }
  const fuera = miembros.filter((m) => noDisponibleEl(m, fecha)).length;
  $("sugInfo").textContent = usados.size ? `Sugerí ${usados.size} ${usados.size === 1 ? "persona" : "personas"}${fuera ? `; ${fuera} no ${fuera === 1 ? "está disponible" : "están disponibles"} ese día` : ""}. Revisa antes de guardar.` : "No encontré personas disponibles con instrumento indicado.";
}
$("btnSugerir").onclick = sugerirEquipo;
function marcarNoDisponibles() {
  const f = formE.fecha.value;
  for (const m of miembros) {
    const el = $("eventoEquipo").querySelector(`[data-ndm="${m.id}"]`);
    if (el) el.hidden = !noDisponibleEl(m, f);
  }
}

// ---------- Reportes del ministerio (administrador) ----------
function abrirReportes() {
  const periodo = $("repPeriodo").value;
  if (!antiguos.cargados && periodo !== "3m") { cargarAntiguos().then(() => { if ($("dlgReportes").open) abrirReportes(); }).catch(() => {}); }
  const hoy = hoyISO();
  const desde = periodo === "anio" ? hoy.slice(0, 4) + "-01-01" : periodo === "3m" ? new Date(Date.now() - 91 * 864e5).toISOString().slice(0, 10) : "0000";
  const hist = historial.filter((h) => (h.fecha || "") >= desde);
  const cuenta = new Map(), ultima = new Map();
  for (const h of historial) for (const id of h.canciones || []) if (!ultima.has(id) || h.fecha > ultima.get(id)) ultima.set(id, h.fecha);
  for (const h of hist) for (const id of h.canciones || []) cuenta.set(id, (cuenta.get(id) || 0) + 1);
  const top = [...cuenta].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, n]) => [porId(id), n]).filter(([c]) => c);
  const maxN = Math.max(1, ...top.map(([, n]) => n));
  const olvidadas = canciones.map((c) => [c, ultima.get(c.id) || ""]).sort((a, b) => a[1].localeCompare(b[1])).slice(0, 10);
  const pasados = eventos.filter((e) => e.fecha < hoy && e.fecha >= desde);
  const porPersona = new Map();
  for (const ev of pasados) for (const a of ev.asignados || []) {
    const p = porPersona.get(a.uid) || { turnos: 0, si: 0, no: 0, sin: 0 };
    p.turnos++; const r = ev.respuestas?.[a.uid]; r === "si" ? p.si++ : r === "no" ? p.no++ : p.sin++;
    porPersona.set(a.uid, p);
  }
  const filasP = [...porPersona].map(([uid, p]) => [miembros.find((m) => m.id === uid)?.nombre || "Ya no está en el equipo", p]).sort((a, b) => b[1].turnos - a[1].turnos);
  $("repCuerpo").innerHTML = `
    <div class="rep-kpis">
      <div><b>${hist.length}</b><span>${hist.length === 1 ? "En vivo registrado" : "En vivos registrados"}</span></div>
      <div><b>${cuenta.size}</b><span>canciones distintas cantadas</span></div>
      <div><b>${pasados.length}</b><span>eventos en la agenda</span></div>
    </div>
    <h3>Las más cantadas</h3>
    ${top.length ? `<div class="rep-barras">${top.map(([c, n]) => `<div class="rep-fila"><span class="rep-n">${esc(c.titulo)}</span><span class="rep-b"><i style="width:${Math.round((n / maxN) * 100)}%"></i></span><b>${n}</b></div>`).join("")}</div>` : `<p class="hint">Todavía no hay En vivos registrados en este periodo. Se registran al tocar Terminar.</p>`}
    <h3>Hace más tiempo que no se cantan</h3>
    <div class="rep-tabla">${olvidadas.map(([c, f]) => `<div><span>${esc(c.titulo)}</span><span class="meta">${f ? haceTxt(f) : "nunca en vivo"}</span></div>`).join("")}</div>
    <h3>Turnos por persona</h3>
    ${filasP.length ? `<table class="rep-t"><thead><tr><th>Persona</th><th>Turnos</th><th>Confirmó</th><th>No pudo</th><th>Sin responder</th></tr></thead><tbody>${filasP.map(([n, p]) => `<tr><td>${esc(n)}</td><td>${p.turnos}</td><td>${p.si}</td><td>${p.no}</td><td>${p.sin}</td></tr>`).join("")}</tbody></table>` : `<p class="hint">No hay eventos pasados con turnos en este periodo.</p>`}`;
  if (!$("dlgReportes").open) $("dlgReportes").showModal();
}
$("repPeriodo").addEventListener("change", abrirReportes);

// ---------- Modo escenario ----------
let escena = { cadId: null, idx: 0, semis: {}, acordes: true, siguiendo: false };
// Vista del escenario: completa o "batería" (solo la estructura, el BPM y la entrada de cada parte)
let vistaEsc = leer("gda_vista_esc", null);
const vistaPorDefecto = () => vistaEsc ?? ((perfil?.instrumentos || []).some((i) => /bater|percus|caj[oó]n/i.test(i)) && !(perfil?.instrumentos || []).some((i) => /voz|guitarra|piano|teclado|bajo|coro/i.test(i)) ? "bateria" : "completa");
function bateriaHTML(s) {
  const ps = partesDe(s.letra);
  const bpm = s.c.bpm;
  const cab = `<div class="bat-cab"><div class="bat-bpm"><b>${bpm || "–"}</b><span>bpm</span></div>
    <div class="bat-info"><strong>${ps.length ? `${ps.length} partes` : "Sin partes marcadas"}</strong><span class="meta">${ps.map((p) => nombreChip(p, ps)).join(" → ") || "Pide al administrador que marque Intro, Verso, Coro… en la canción."}</span></div></div>`;
  return cab + ps.map((p, i) => {
    const lineas = p.texto.split("\n").filter((x) => x.trim());
    const cue = lineas[0] || "";
    return `<section class="h-bloque bat-parte" data-parte="${i}" style="--pc:${p.color}">
      <span class="bat-n">${i + 1}</span>
      <div class="bat-txt"><strong>${esc(nombreChip(p, ps))}</strong>${lineas.length ? `<span class="meta">${lineas.length} ${lineas.length === 1 ? "renglón" : "renglones"}</span>` : `<span class="meta">Instrumental</span>`}
      ${cue ? `<p class="bat-cue">Entra con: “${esc(cue.length > 48 ? cue.slice(0, 46) + "…" : cue)}”</p>` : ""}</div></section>`;
  }).join("");
}
$("escVista").addEventListener("click", (e) => {
  const b = e.target.closest("[data-vista]"); if (!b) return;
  vistaEsc = b.dataset.vista; guardar("gda_vista_esc", vistaEsc);
  pintarVistaBtn(); pintarEscena();
});
function pintarVistaBtn() { const v = vistaPorDefecto(); $("escVista").querySelectorAll("[data-vista]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.vista === v)); }
let fsEsc = leer("gda_fs_esc", 1);
let proyector = false; // solo dura mientras está abierto el En vivo
let scrollVel = 0, scrollRaf = null, wake = null;
const VELS = [0, 18, 32, 55, -1]; // -1 = según el BPM de la canción
const VEL_TXT = ["Desplazar", "Lento", "Medio", "Rápido", "Según BPM"];
let capo = leer("gda_capo", 0);
const textoCapo = () => (capo ? `Capo ${capo}` : "Capo");
function cambiarCapo() { capo = (capo + 1) % 8; guardar("gda_capo", capo); if (!$("esc").hidden) pintarEscena(); if ($("dlgHoja").open) pintarHoja(); aviso(capo ? `Capo en el traste ${capo}: los acordes se ven como los tocas` : "Sin capo"); }
$("escCapo").addEventListener("click", (e) => { e.stopPropagation(); cambiarCapo(); });
$("escProy")?.addEventListener("click", () => { proyector = !proyector; pintarEscena(); });
$("escMasAj").addEventListener("click", (e) => {
  e.stopPropagation();
  const abrir = $("escAjustes").hidden;
  $("escAjustes").hidden = !abrir; $("escMasAj").setAttribute("aria-expanded", abrir);
});
$("escCuerpo").addEventListener("pointerdown", () => { $("escAjustes").hidden = true; $("escMasAj").setAttribute("aria-expanded", "false"); });
$("hojaMasAj").addEventListener("click", (e) => {
  e.stopPropagation();
  const abrir = $("hojaAjustes").hidden;
  $("hojaAjustes").hidden = !abrir; $("hojaMasAj").setAttribute("aria-expanded", abrir);
});
$("hojaMenuLista").addEventListener("click", () => { $("hojaMenuLista").hidden = true; $("hojaMenu").setAttribute("aria-expanded", "false"); });
$("hojaMenu").addEventListener("click", (e) => {
  e.stopPropagation();
  const abrir = $("hojaMenuLista").hidden;
  $("hojaMenuLista").hidden = !abrir; $("hojaMenu").setAttribute("aria-expanded", abrir);
});
document.addEventListener("click", (e) => { if (!e.target.closest(".menu-mas")) { $("hojaMenuLista").hidden = true; $("hojaMenu").setAttribute("aria-expanded", "false"); } });
$("hojaEnsayar").onclick = () => { const id = hoja.id; $("dlgHoja").close(); abrirEscenario("__una:" + id, 0); };
$("hojaCapo").addEventListener("click", (e) => { e.stopPropagation(); cambiarCapo(); });

function cancionesDe(cadId) {
  if (String(cadId).startsWith("__una:")) { const c = porId(cadId.slice(6)); return c ? [{ c, letra: c.letra, semis: hoja.id === c.id ? hoja.semis : 0 }] : []; }
  if (cadId === "__sala") {
    const lista = sala?.rol === "dir" ? salaLista : salaDatos.lista || [];
    return lista.filter((b) => porId(b.id)).map((b) => ({ c: porId(b.id), letra: (b.ak && letrasConAcordes.get(b.ak)) || b.letraSL || b.letra || porId(b.id).letra, semis: b.semis || 0 }));
  }
  const k = cadenaPorId(cadId);
  const blq = k && k.id === cadenaAbierta && sucio ? bloques : k?.bloques || [];
  const local = blq === bloques;
  return blq.filter((b) => b.t === "c" && porId(b.id)).map((b) => ({ c: porId(b.id), letra: (local ? b.letra : letraBloque(b, cadId)) ?? porId(b.id).letra, semis: semisBloque(b, k) }));
}
function abrirEscenario(cadId, idx = 0, siguiendo = false) {
  proyector = false;
  const lista = cancionesDe(cadId);
  if (!lista.length) return aviso("La cadena no tiene canciones");
  escena = { cadId, idx: Math.min(idx, lista.length - 1), semis: {}, acordes: veAcordes() && leer("gda_acordes", true), siguiendo };
  $("esc").hidden = false;
  document.body.classList.add("enVivo");
  pantallaActiva();
  pintarEscena();
}
function pintarEscena() {
  const lista = cancionesDe(escena.cadId);
  if (!lista.length) return cerrarEscenario();
  escena.idx = Math.max(0, Math.min(escena.idx, lista.length - 1));
  const s = lista[escena.idx];
  const semis = (s.semis + (escena.semis[escena.idx] || 0) + 18) % 12 - 6;
  $("escTitulo").textContent = `${escena.idx + 1}. ${s.c.titulo}`;
  $("escMeta").textContent = [`${escena.idx + 1} de ${lista.length}`, s.c.bpm ? s.c.bpm + " bpm" : "", lista[escena.idx + 1] ? `Sigue: ${lista[escena.idx + 1].c.titulo}` : "Última"].filter(Boolean).join(" · ");
  $("escTono").textContent = (s.c.tono ? tonoTranspuesto(s.c.tono, semis, notacion) : semis ? (semis > 0 ? "+" : "") + semis : "Tono") + (capo && veAcordes() ? ` ·c${capo}` : "");
  $("escCapo").textContent = textoCapo();
  $("escCapo").setAttribute("aria-pressed", capo > 0);
  $("escAcordes").setAttribute("aria-pressed", escena.acordes);
  $("escHoja").style.setProperty("--fs", proyector ? Math.min(2.4, fsEsc * 1.4) : fsEsc);
  $("escHoja").classList.toggle("sin-ac", !escena.acordes || !tieneAcordes(s.letra) || proyector);
  $("esc").classList.toggle("proy", proyector);
  $("esc").classList.toggle("proy-limpio", proyector && !dirigiendo());
  $("escProy")?.setAttribute("aria-pressed", proyector);
  $("filaMaterial").hidden = !enlacesDe(s.c).length;
  const vBat = vistaPorDefecto() === "bateria"; pintarVistaBtn();
  $("escHoja").classList.toggle("bateria", vBat);
  if (vBat) $("escHoja").innerHTML = notaHTML(s.c.id) + (s.c.notas ? `<p class="nota-m">${esc(s.c.notas)}</p>` : "") + bateriaHTML(s);
  else $("escHoja").innerHTML = notaHTML(s.c.id) + (s.c.notas ? `<p class="nota-m">${esc(s.c.notas)}</p>` : "") + hojaHTML(s.letra, { acordes: escena.acordes && !proyector, semis: semis - (veAcordes() ? capo : 0), tono: s.c.tono, notacion });
  aplicarCols();
  $("escChips").innerHTML = chipsPartes(s.letra);
  $("escChips").hidden = !partesDe(s.letra).length;
  $("escMas").hidden = !(sala?.rol === "dir" && escena.cadId === "__sala" && !escena.siguiendo);
  pintarBotonesVivo();
  const metro = $("escMetro");
  $("filaMetro").hidden = !s.c.bpm;
  $("escMetroT").textContent = s.c.bpm ? `${s.c.bpm} bpm` : "";
  if (metronomo.on) arrancarMetronomo(s.c.bpm);
  escena.padNota = s.c.tono ? notaDeTono(s.c.tono, semis) : null;
  $("escPadT").textContent = escena.padNota === null ? "Sin tono" : `Pad ${tonoTranspuesto(s.c.tono, semis, notacion).replace(/m$/, "")}`;
  $("escPad").disabled = escena.padNota === null && !pad.on;
  if (pad.on && escena.padNota !== null) tocarPad(escena.padNota);
  $("escPad").setAttribute("aria-pressed", pad.on);
  $("escAnt").disabled = escena.idx === 0;
  $("escSig").disabled = escena.idx === lista.length - 1;
  $("escCuerpo").scrollTop = 0;
  pintarSigue();
  marcarParte();
}
// En la hoja de quien sigue la sala: resalta la parte que se está cantando y la lleva a la vista
function marcarParte() {
  const hojaEl = $("escHoja");
  let i = -1;
  if (escena.siguiendo && salaDatos.idx === escena.idx && salaDatos.parte) {
    i = typeof salaDatos.parteIdx === "number" ? salaDatos.parteIdx : -1;
    if (i < 0) {
      const s = cancionesDe(escena.cadId)[escena.idx];
      i = s ? partesDe(s.letra).findIndex((p) => p.clave === claveParte(salaDatos.parte)) : -1;
    }
  } else if (dirigiendo() && cancIdx === escena.idx) i = parteIdx;
  else if (escena.siguiendo || dirigiendo()) i = -1;
  else return; // tocando solo: la parte la marca quien toca la barra
  if (i < 0) {
    hojaEl.querySelectorAll(".h-bloque.actual").forEach((b) => b.classList.remove("actual"));
    marcarChip($("escChips"), -1);
    return;
  }
  irABloque(hojaEl, $("escChips"), i, $("escCuerpo"), { resaltar: true });
}
// Tocar una parte (en la barra o en su encabezado): el director la envía a todos
function tocarParte(i) {
  if (dirigiendo()) { cancIdx = escena.idx; irParte(i); return; }
  irABloque($("escHoja"), $("escChips"), i, $("escCuerpo"), { resaltar: !escena.siguiendo });
}
$("escChips").addEventListener("click", (e) => { const b = e.target.closest("[data-chip]"); if (b) tocarParte(+b.dataset.chip); });
// Tocar cualquier parte de la letra (no solo los botones) lleva a esa parte; el director la manda a todos
$("escHoja").addEventListener("click", (e) => {
  const bl = e.target.closest(".h-bloque[data-parte]");
  if (!bl || +bl.dataset.parte < 0) return;
  if (e.target.closest(".ac") && !dirigiendo()) return; // el acorde abre su diagrama
  if (getSelection?.().toString()) return;
  bl.classList.remove("toque"); void bl.offsetWidth; bl.classList.add("toque");
  tocarParte(+bl.dataset.parte);
});
$("escCuerpo").addEventListener("scroll", () => {
  espiarParte($("escHoja"), $("escChips"), $("escCuerpo"));
  // El director se desplaza con el dedo, el mouse o "Desplazar": la parte que está leyendo se envía a todos
  if (!dirigiendo() || Date.now() - ($("escCuerpo")._auto || 0) < 900) return;
  clearTimeout(enviarPorScroll.t);
  enviarPorScroll.t = setTimeout(enviarPorScroll, 250);
}, { passive: true });
// Parte que está en la "línea de lectura" (un tercio desde arriba de la pantalla)
function parteEnLectura() {
  const cu = $("escCuerpo"), caja = cu.getBoundingClientRect();
  const bloques = [...$("escHoja").querySelectorAll(".h-bloque[data-parte]")].filter((b) => +b.dataset.parte >= 0);
  if (!bloques.length) return -1;
  if (cu.scrollTop <= 4) return +bloques[0].dataset.parte;
  const linea = caja.top + caja.height * 0.35;
  let act = +bloques[0].dataset.parte;
  for (const b of bloques) if (b.getBoundingClientRect().top <= linea) act = +b.dataset.parte;
  // Al llegar al final, la última parte visible
  if (cu.scrollTop + cu.clientHeight >= cu.scrollHeight - 4) {
    const ult = bloques[bloques.length - 1];
    if (ult.getBoundingClientRect().top < caja.bottom - 40) act = Math.max(act, +ult.dataset.parte);
  }
  return act;
}
function enviarPorScroll() {
  if (!dirigiendo()) return;
  const i = parteEnLectura();
  if (i < 0 || (cancIdx === escena.idx && i === parteIdx)) return;
  cancIdx = escena.idx;
  irParte(i, { sinMover: true });
}

metronomo.alPulso = () => { const b = $("escMetro"); b.classList.add("pulso"); setTimeout(() => b.classList.remove("pulso"), 90); };
function pararMetronomo() { detenerMetronomo(); $("escMetro").setAttribute("aria-pressed", "false"); }
// Pad de fondo
function apagarPad() { pararPad(); $("escPad").setAttribute("aria-pressed", "false"); $("hojaPad").setAttribute("aria-pressed", "false"); }
$("escPad").addEventListener("click", () => {
  if (pad.on) return apagarPad();
  if (escena.padNota === null || escena.padNota === undefined) return aviso("Esta canción no tiene tono guardado.");
  tocarPad(escena.padNota); $("escPad").setAttribute("aria-pressed", "true");
});
$("escPadVol").value = leer("gda_pad_vol", 0.6); volumenPad(+$("escPadVol").value);
$("escPadVol").addEventListener("input", (e) => { volumenPad(+e.target.value); guardar("gda_pad_vol", +e.target.value); });
$("hojaPad").addEventListener("click", () => {
  if (pad.on) return apagarPad();
  const c = porId(hoja.id); const n = c?.tono ? notaDeTono(c.tono, hoja.semis) : null;
  if (n === null) return aviso("Esta canción no tiene tono guardado.");
  tocarPad(n); $("hojaPad").setAttribute("aria-pressed", "true");
});
$("dlgHoja").addEventListener("close", () => { if ($("esc").hidden) apagarPad(); });
let dosCol = leer("gda_dos_col", false);
function aplicarCols() {
  const ancho = innerWidth >= 820;
  $("escHoja").classList.toggle("dos-col", dosCol && ancho);
  $("escCols").setAttribute("aria-pressed", dosCol && ancho);
  ajustarAncho($("escHoja"));
}
$("escCols").onclick = () => { dosCol = !dosCol; guardar("gda_dos_col", dosCol); aplicarCols(); };
addEventListener("resize", () => { if (!$("esc").hidden) aplicarCols(); });
$("escMetro").addEventListener("click", () => {
  metronomo.on = !metronomo.on;
  $("escMetro").setAttribute("aria-pressed", metronomo.on);
  if (metronomo.on) arrancarMetronomo(cancionesDe(escena.cadId)[escena.idx]?.c.bpm); else pararMetronomo();
});
function pintarSigue() {
  const el = $("escSigue");
  if (dirigiendo()) {
    el.hidden = false;
    el.classList.add("dirige");
    $("escSigueT").textContent = "Dirigiendo: toca una parte y todos te siguen";
    return;
  }
  el.classList.remove("dirige");
  if (!escena.siguiendo && !sala && esDirector()) {
    el.hidden = false;
    el.classList.add("dirige");
    $("escSigueT").textContent = "Solo en tu pantalla. Para que los demás te sigan: toca En vivo → Empezar En vivo.";
    return;
  }
  el.hidden = !escena.siguiendo;
  if (escena.siguiendo) $("escSigueT").textContent = `En vivo con ${salaDatos.porNombre || salaDatos.director || "el director"}${salaDatos.parte ? ": " + salaDatos.parte : ""}${salaDatos.aviso ? " · " + salaDatos.aviso : ""}`;
}
function irCancion(d) {
  escena.idx += d; pararScroll(); pintarEscena();
  if (dirigiendo()) { cancIdx = escena.idx; irParte(-1); }
}
// ¿El director está mirando su hoja de la misma cadena que dirige?
const dirigiendo = () => sala?.rol === "dir" && !$("esc").hidden && escena.cadId === sala.cadId && !escena.siguiendo;
function cerrarEscenario() {
  pararScroll();
  pararMetronomo();
  apagarPad();
  $("esc").hidden = true;
  if (escena.siguiendo && sala) { escena.siguiendo = false; $("vivo").hidden = false; return; }
  if (sala?.rol === "dir") { $("dir").hidden = false; pintarDir(); return; }
  document.body.classList.remove("enVivo");
  soltarPantalla();
}
function pararScroll() { scrollVel = 0; cancelAnimationFrame(scrollRaf); $("escScroll").textContent = VEL_TXT[0]; $("escScroll").setAttribute("aria-pressed", "false"); }
function velocidadBPM() {
  const s = cancionesDe(escena.cadId)[escena.idx];
  const bpm = s?.c.bpm || 80;
  const renglones = Math.max(4, (s?.letra || "").split("\n").filter((l) => l.trim() && !esLineaAcordes(l)).length);
  const segundos = (renglones * 8 * 60) / bpm;
  const cu = $("escCuerpo"), recorrido = Math.max(200, $("escHoja").scrollHeight - cu.clientHeight * 0.4);
  return Math.max(6, recorrido / segundos);
}
function arrancarScroll() {
  let ult = performance.now(), acum = 0;
  const v = VELS[scrollVel] === -1 ? velocidadBPM() : VELS[scrollVel];
  const paso = (t) => {
    if (!scrollVel) return;
    acum += ((t - ult) / 1000) * v; ult = t;
    if (acum >= 1) { $("escCuerpo").scrollTop += Math.floor(acum); acum -= Math.floor(acum); }
    scrollRaf = requestAnimationFrame(paso);
  };
  scrollRaf = requestAnimationFrame(paso);
}
$("esc").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.id === "escSalir") cerrarEscenario();
  if (b.id === "escAnt") irCancion(-1);
  if (b.id === "escSig") irCancion(1);
  if (b.id === "escAcordes") { escena.acordes = !escena.acordes; guardar("gda_acordes", escena.acordes); pintarEscena(); }
  if (b.dataset.etr) { escena.semis[escena.idx] = (escena.semis[escena.idx] || 0) + +b.dataset.etr; pintarEscena(); }
  if (b.dataset.efs) { fsEsc = Math.min(2.4, Math.max(0.6, fsEsc + b.dataset.efs * 0.1)); guardar("gda_fs_esc", +fsEsc.toFixed(2)); $("escHoja").style.setProperty("--fs", fsEsc); ajustarAncho($("escHoja")); }
  if (b.id === "escScroll") {
    scrollVel = (scrollVel + 1) % VELS.length;
    b.textContent = VEL_TXT[scrollVel];
    b.setAttribute("aria-pressed", scrollVel > 0);
    cancelAnimationFrame(scrollRaf);
    if (scrollVel) arrancarScroll();
  }
});
// Pedal bluetooth o teclado: AvPág/flechas bajan la hoja y pasan a la siguiente canción al llegar al final
document.addEventListener("keydown", (e) => {
  if ($("esc").hidden || e.target.matches?.("input, textarea, select")) return;
  if (dirigiendo()) {
    if (["PageDown", "ArrowRight", "ArrowDown", " "].includes(e.key)) { e.preventDefault(); pasoDir(1); }
    if (["PageUp", "ArrowLeft", "ArrowUp"].includes(e.key)) { e.preventDefault(); pasoDir(-1); }
    if (e.key === "Escape") cerrarEscenario();
    return;
  }
  const cu = $("escCuerpo");
  const alFinal = cu.scrollTop + cu.clientHeight >= cu.scrollHeight - 4;
  const alInicio = cu.scrollTop <= 4;
  if (["PageDown", "ArrowDown", " "].includes(e.key)) { e.preventDefault(); alFinal ? irCancion(1) : cu.scrollBy({ top: cu.clientHeight * 0.8, behavior: "smooth" }); }
  if (["PageUp", "ArrowUp"].includes(e.key)) { e.preventDefault(); alInicio ? irCancion(-1) : cu.scrollBy({ top: -cu.clientHeight * 0.8, behavior: "smooth" }); }
  if (e.key === "ArrowRight") irCancion(1);
  if (e.key === "ArrowLeft") irCancion(-1);
  if (e.key === "Escape") cerrarEscenario();
});
// Deslizar a los lados para cambiar de canción
let toque = null;
$("escCuerpo").addEventListener("touchstart", (e) => { toque = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }, { passive: true });
$("escCuerpo").addEventListener("touchend", (e) => {
  if (!toque) return;
  const dx = e.changedTouches[0].clientX - toque.x, dy = e.changedTouches[0].clientY - toque.y;
  if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) {
    const lista = cancionesDe(escena.cadId);
    const d = dx < 0 ? 1 : -1;
    if (escena.idx + d >= 0 && escena.idx + d < lista.length) irCancion(d);
  }
  toque = null;
});

async function pantallaActiva() { try { wake = await navigator.wakeLock?.request("screen"); } catch {} }
function soltarPantalla() { try { wake?.release(); } catch {} wake = null; }
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && document.body.classList.contains("enVivo")) pantallaActiva(); });

// ---------- Modo en vivo (salas con código) ----------
const PARTES = ["Intro", "Estrofa 1", "Estrofa 2", "Estrofa 3", "Estrofa 4", "Estrofa 5", "Pre-coro", "Coro", "Puente", "Solo", "Solo de batería", "Final"];
const AVISOS = ["Repetir coro", "Subir un tono", "Bajar un tono", "Subir intensidad", "Bajar intensidad", "Solo bombo", "Solo voces", "Solo instrumentos"];
const SALA_ID = "envivo"; // un solo En vivo para todo el ministerio: nadie necesita código
let sala = leer("gda_sala", null); // {rol:"dir"|"ver", codigo, cadId}
let botones = leer("gda_botones", []);
let avisosCus = leer("gda_avisos", []);
let cancIdx = 0, parteIdx = -1, ahora = { cancion: "", parte: "" }, unsub = null, avisoActual = "", ultimoAviso = "";
let salaDatos = {};
const vivo = $("vivo"), dir = $("dir");

const clave = (s) => { let k = norm(s).replace(/[\s-]/g, ""); if (k === "estribillo") k = "coro"; return k.replace(/^verso/, "estrofa"); };
// Busca en la letra el bloque de una parte ("Coro", "Estrofa 2"…) y lo devuelve sin acordes
function extraer(letra, parte) {
  const k = clave(String(parte).split(":")[0]);
  let dentro = false, encontrado = null;
  for (const ln of analizar(letra)) {
    if (ln.t === "sec") {
      if (encontrado) break;
      dentro = clave(ln.texto.split(/\s{2,}|\//)[0]) === k;
      if (dentro) encontrado = [];
    } else if (dentro) {
      if (ln.t === "le") encontrado.push(ln.texto.trim());
      if (ln.t === "vac") encontrado.push("");
    }
  }
  return encontrado ? encontrado.join("\n").trim().slice(0, 2900) : "";
}

function abrirSala() {
  if (!sala || !activo()) return;
  if ($("dlgVivo").open) $("dlgVivo").close();
  document.body.classList.add("enVivo");
  if (sala.rol === "dir") {
    dir.hidden = false; pintarDir();
    if (sala.cadId === "__sala" && !salaLista.length) getDoc(doc(db, "salas", sala.codigo)).then((s) => { const d = s.data() || {}; salaLista = d.lista || []; cancIdx = d.idx || 0; parteIdx = typeof d.parteIdx === "number" ? d.parteIdx : -1; pintarDir(); }).catch(() => {});
  }
  else { vivo.hidden = false; aplicarPrefs(); escuchar(); }
  escucharChat(); pintarBotonesVivo(); iniciarPresencia(); pintarRed();
  pantallaActiva();
}
function salirSala({ terminar = true } = {}) {
  if (terminar && sala?.rol === "dir" && !sala.ayudante && (envivo?.tocadas || []).length) {
    const prox = eventos.find((e) => e.fecha === hoyISO());
    addDoc(collection(db, "historial"), { fecha: hoyISO(), canciones: envivo.tocadas, director: perfil.nombre, evento: prox?.titulo || "", creado: serverTimestamp() }).catch(() => {});
  }
  if (terminar && sala?.rol === "dir" && !sala.ayudante) setDoc(doc(db, "salas", SALA_ID), { activa: false, actualizado: serverTimestamp() }, { merge: true }).catch(() => {});
  if (!$("esc").hidden && (escena.siguiendo || escena.cadId === "__sala")) { pararScroll(); pararMetronomo(); apagarPad(); $("esc").hidden = true; }
  salaLista = [];
  pararChat(); $("chat").hidden = true; pararPresencia(); $("sinRed").hidden = true;
  unsub?.(); unsub = null; sala = null; guardar("gda_sala", null);
  vivo.hidden = true; dir.hidden = true;
  if (escena.siguiendo) { escena.siguiendo = false; $("esc").hidden = true; }
  document.body.classList.remove("enVivo");
  soltarPantalla();
}
// La sala tiene su propia lista de canciones: empieza con la cadena elegida (o vacía) y se le pueden sumar otras
let salaLista = [];
const itemSala = (b, cadId) => {
  const o = { id: b.id };
  const s = semisBloque(b, cadenaPorId(cadId));
  if (s) o.semis = s;
  if (b.letra !== undefined) { o.letraSL = soloLetra(letraBloque(b, cadId)); if (b.k) o.ak = claveBloque(cadId, b.k); }
  return o;
};
async function crearSala({ cadId = $("vivoCadena").value, lista = null, abrirHoja = false } = {}) {
  const k = cadenaPorId(cadId);
  salaLista = lista || (k ? (k.bloques || []).filter((b) => b.t === "c" && porId(b.id)).map((b) => itemSala(b, k.id)) : []);
  try {
    await setDoc(doc(db, "salas", SALA_ID), {
      activa: true, titulo: k?.nombre || "", cadenaId: k?.id || "", lista: salaLista, idx: 0, parteIdx: null,
      cancion: "", parte: "", texto: "", aviso: "", siguiente: "", dueno: user.uid, director: perfil.nombre,
      sesion: Math.random().toString(36).slice(2, 10), ayudantes: [], tocadas: [], por: user.uid, porNombre: perfil.nombre,
      inicio: serverTimestamp(), actualizado: serverTimestamp()
    });
    sala = { rol: "dir", codigo: SALA_ID, cadId: "__sala" };
    guardar("gda_sala", sala);
    cancIdx = 0; parteIdx = -1; ahora = { cancion: "", parte: "" };
    abrirSala();
    if (abrirHoja && salaLista.length) { dir.hidden = true; abrirEscenario("__sala", 0); irParte(-1); }
  } catch (e) { fallo(e, "No se pudo empezar el En vivo. Revisa tu conexión."); }
}
// Tomar la dirección de un En vivo que ya está en curso (sin borrar lo que está sonando)
function tomarDireccion() {
  const d = envivo || {};
  salaLista = d.lista || [];
  cancIdx = d.idx || 0; parteIdx = typeof d.parteIdx === "number" ? d.parteIdx : -1;
  ahora = { cancion: d.cancion || "", parte: d.parte || "" };
  sala = { rol: "dir", codigo: SALA_ID, cadId: "__sala" };
  guardar("gda_sala", sala);
  setDoc(doc(db, "salas", SALA_ID), { dueno: user.uid, director: perfil.nombre, actualizado: serverTimestamp() }, { merge: true }).catch((e) => fallo(e));
  abrirSala();
}
async function guardarListaSala() {
  try { await setDoc(doc(db, "salas", sala.codigo), { lista: salaLista, por: user.uid, porNombre: perfil.nombre, actualizado: serverTimestamp() }, { merge: true }); }
  catch (e) { fallo(e, "No se pudo agregar la canción. Revisa tu internet."); }
}
// Pone una canción del repertorio justo después de la actual y la toca de inmediato
async function tocarEnSala(id) {
  if (!sala || sala.rol !== "dir") return;
  const ya = salaLista.findIndex((b) => b.id === id);
  let pos;
  if (ya >= 0) pos = ya;
  else {
    pos = salaLista.length ? Math.min(cancIdx + 1, salaLista.length) : 0;
    salaLista.splice(pos, 0, { id });
    await guardarListaSala();
  }
  $("dlgSalaCancion").close();
  if ($("dlgHoja").open) $("dlgHoja").close();
  cancIdx = pos;
  if (!$("esc").hidden && escena.cadId === "__sala") { escena.idx = pos; pintarEscena(); }
  irParte(-1);
  pintarDir();
  aviso(`Ahora: ${porId(id)?.titulo}`);
}
function abrirSalaCancion() {
  $("salaCancionTit").textContent = modoSalaCancion === "sugerir" ? "Sugerir una canción" : "Tocar otra canción";
  $("salaBuscar").value = ""; pintarSalaCancion(); $("dlgSalaCancion").showModal(); setTimeout(() => $("salaBuscar").focus(), 50); }
function pintarSalaCancion() {
  const q = norm($("salaBuscar").value);
  const en = new Set(salaLista.map((b) => b.id));
  $("salaLista").innerHTML = canciones.filter((c) => coincide(c, q, "Todas")).map((c) => `
    <button class="cancion" data-sec="${esc(c.seccion)}" data-tocar-sala="${c.id}">
      <span class="info"><strong>${esc(c.titulo)}</strong><span class="meta"><span class="etq">${esc(c.seccion)}</span>${en.has(c.id) ? "Ya está en la sala" : ""}</span></span>
      <span class="datos">${c.tono && veAcordes() ? `<span class="tono">${esc(tonoTranspuesto(c.tono, 0, notacion))}</span>` : ""}</span>
    </button>`).join("") || `<div class="vacio">Ninguna canción coincide.</div>`;
}
$("salaBuscar").addEventListener("input", pintarSalaCancion);
$("salaLista").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tocar-sala]");
  if (!b) return;
  if (modoSalaCancion === "sugerir") {
    const c = porId(b.dataset.tocarSala);
    enviarChat(c.titulo, { tipo: "sug", cancionId: c.id });
    modoSalaCancion = "tocar";
    $("dlgSalaCancion").close();
    return aviso("Sugerencia enviada");
  }
  tocarEnSala(b.dataset.tocarSala);
});
$("dlgSalaCancion").addEventListener("close", () => (modoSalaCancion = "tocar"));
$("escMas").addEventListener("click", () => (modoSalaCancion = "tocar"), true);
$("escMas").onclick = abrirSalaCancion;
// Desde la hoja de una canción: tocarla ya en la sala, o abrir una sala nueva con ella
$("hojaSala").onclick = () => {
  if (sala?.rol === "dir") return tocarEnSala(hoja.id);
  if (sala) return aviso("Estás siguiendo el En vivo. Sal de él para dirigir.");
  if (envivo?.activa) { tomarDireccion(); return tocarEnSala(hoja.id); }
  $("dlgHoja").close();
  crearSala({ cadId: "", lista: [{ id: hoja.id }], abrirHoja: true });
};
// Entrar al En vivo: directo a la hoja siguiendo al director
function unirse() {
  if (!envivo?.activa) return aviso("El director todavía no ha empezado el En vivo");
  if ($("dlgVivo").open) $("dlgVivo").close();
  sala = { rol: "ver", codigo: SALA_ID };
  guardar("gda_sala", sala);
  entrarAHoja = true;
  abrirSala();
}
let entrarAHoja = false;

// Todos escuchan si hay un En vivo activo, para iluminar el botón y mostrar el aviso
let envivo = { activa: undefined }, subEnvivo = null;
function escucharEnvivo() {
  subEnvivo?.();
  subEnvivo = onSnapshot(doc(db, "salas", SALA_ID), (s) => {
    const antes = envivo?.activa;
    envivo = s.exists() ? s.data() : { activa: false };
    if (antes === false && envivo?.activa && envivo.dueno !== user.uid) avisar("Empezó el En vivo", `${envivo.director || "El director"} empezó. Toca para entrar.`, "envivo");
    const on = !!envivo?.activa;
    $("btnVivo").classList.toggle("activo-vivo", on);
    const mio = sala?.rol === "dir";
    const banda = $("bandaVivo");
    banda.hidden = !on || !!sala;
    if (on && !sala) banda.textContent = `${envivo.director || "El director"} empezó el En vivo${envivo.cancion ? ` · ${envivo.cancion}` : ""}. Toca aquí para entrar`;
    pintarBotonesVivo();
    revisarObs();
    if (sala?.rol === "dir" && pestanaDir === "equipo") pintarDir();
    if (sala && envivo?.activa) iniciarPresencia();
    if (on && sala) escucharChat(); else if (!on) pararChat();
    // Un ayudante (o el director) movió la canción: los demás que dirigen se ponen al día
    if (mio && on && envivo.por && envivo.por !== user.uid) sincronizarDesdeEnvivo();
    // Al ayudante le quitaron el permiso: vuelve a seguir
    if (sala?.ayudante && on && !soyAyudante()) { aviso("El director te quitó el permiso de pasar las canciones"); volverASeguir(); return; }
    // Otro director tomó el control: este pasa a seguirlo
    if (mio && !sala.ayudante && on && envivo.dueno && envivo.dueno !== user.uid) { aviso(`${envivo.director || "Otra persona"} tomó la dirección`); salirSala({ terminar: false }); sala = { rol: "ver", codigo: SALA_ID }; guardar("gda_sala", sala); entrarAHoja = true; abrirSala(); }
    // El director terminó: quien seguía sale
    if (antes && !on && (sala?.rol === "ver" || sala?.ayudante)) { aviso("El director terminó el En vivo"); salirSala({ terminar: false }); }
  }, () => {});
}
$("bandaVivo").onclick = unirse;

// ---------- Modo transmisión (OBS): ?obs en la dirección ----------
// Muestra solo la letra sobre fondo transparente y entra sola cuando empieza el En vivo
const MODO_OBS = new URLSearchParams(location.search).has("obs");
if (MODO_OBS) document.documentElement.classList.add("obs");
function revisarObs() {
  if (!MODO_OBS || !envivo) return;
  if (envivo.activa && !sala) { sala = { rol: "ver", codigo: SALA_ID }; entrarAHoja = false; abrirSala(); }
}

// ---------- Ayudantes: otros miembros que también pueden pasar canciones ----------
const soyAyudante = () => !!envivo?.activa && (envivo.ayudantes || []).includes(user?.uid);
function sincronizarDesdeEnvivo() {
  const d = envivo;
  if (Array.isArray(d.lista)) salaLista = d.lista;
  cancIdx = d.idx || 0;
  parteIdx = typeof d.parteIdx === "number" ? d.parteIdx : -1;
  ahora = { cancion: d.cancion || "", parte: d.parte || "" };
  avisoActual = d.aviso || "";
  pintarDir();
  if (!$("esc").hidden && escena.cadId === "__sala" && !escena.siguiendo) {
    if (escena.idx !== cancIdx) { escena.idx = cancIdx; pintarEscena(); } else { marcarParte(); pintarSigue(); }
  }
}
function tomarComoAyudante() {
  if (!soyAyudante()) return aviso("El director aún no te dio permiso");
  const d = envivo;
  salaLista = d.lista || [];
  cancIdx = d.idx || 0; parteIdx = typeof d.parteIdx === "number" ? d.parteIdx : -1;
  ahora = { cancion: d.cancion || "", parte: d.parte || "" };
  unsub?.(); unsub = null;
  sala = { rol: "dir", codigo: SALA_ID, cadId: "__sala", ayudante: true };
  guardar("gda_sala", sala);
  vivo.hidden = true;
  if (!$("esc").hidden) { escena.siguiendo = false; $("esc").hidden = true; }
  document.body.classList.add("enVivo");
  abrirEscenario("__sala", cancIdx);
  marcarPresente();
  aviso("Ahora tú también pasas las canciones");
}
function volverASeguir() {
  if (!$("esc").hidden) { pararScroll(); pararMetronomo(); apagarPad(); $("esc").hidden = true; }
  dir.hidden = true;
  sala = { rol: "ver", codigo: SALA_ID };
  guardar("gda_sala", sala);
  entrarAHoja = true;
  abrirSala();
}
async function cambiarAyudante(uid, si) {
  try { await updateDoc(doc(db, "salas", SALA_ID), { ayudantes: si ? arrayUnion(uid) : arrayRemove(uid) }); }
  catch (e) { fallo(e); }
}
function pintarBotonesVivo() {
  const puede = soyAyudante() && sala?.rol === "ver";
  $("vtomar").hidden = !puede;
  $("escTomar").hidden = !(puede && escena.siguiendo && !$("esc").hidden);
  $("escChat").hidden = !sala || !envivo?.activa;
  pintarBurbuja();
}
$("vtomar").onclick = tomarComoAyudante;
$("escTomar").onclick = tomarComoAyudante;

// ---------- Quién está conectado al En vivo ----------
let latido = null, subPresentes = null, presentes = [], presSesion = null;
function marcarPresente() {
  if (!sala || !envivo?.activa || !envivo.sesion || MODO_OBS) return;
  setDoc(doc(db, "salas", SALA_ID, "presentes", user.uid), {
    uid: user.uid, nombre: perfil.nombre, rol: perfil.rol, instrumentos: perfil.instrumentos || [], sesion: envivo.sesion,
    modo: sala.rol === "dir" ? (sala.ayudante ? "pasa" : "dirige") : "sigue", visto: serverTimestamp()
  }).catch(() => {});
}
let latidoSesion = null;
function iniciarPresencia() {
  if (!latido || latidoSesion !== envivo?.sesion) {
    clearInterval(latido);
    latidoSesion = envivo?.sesion || null;
    latido = setInterval(marcarPresente, 25000);
    marcarPresente();
  }
  if (sala?.rol === "dir" && envivo?.sesion && presSesion !== envivo.sesion) {
    subPresentes?.(); presSesion = envivo.sesion;
    subPresentes = onSnapshot(query(collection(db, "salas", SALA_ID, "presentes"), where("sesion", "==", presSesion)), (snap) => {
      presentes = snap.docs.map((d) => d.data());
      if (sala?.rol === "dir") pintarDir();
    }, () => {});
  }
}
function pararPresencia() {
  clearInterval(latido); latido = null; latidoSesion = null;
  subPresentes?.(); subPresentes = null; presSesion = null; presentes = [];
  if (user) deleteDoc(doc(db, "salas", SALA_ID, "presentes", user.uid)).catch(() => {});
}
// Conectado = dio señal en los últimos 70 segundos
const conectados = () => presentes.filter((p) => p.uid !== user.uid && p.visto?.seconds && Date.now() / 1000 - p.visto.seconds < 70);
setInterval(() => { if (sala?.rol === "dir" && !dir.hidden && pestanaDir === "equipo") pintarDir(); }, 20000);

// ---------- Sin internet durante el En vivo ----------
function pintarRed() { $("sinRed").hidden = navigator.onLine || !sala; }
addEventListener("online", () => { pintarRed(); marcarPresente(); });
addEventListener("offline", pintarRed);

// ---------- Chat del En vivo ----------
let subChat = null, chatSesion = null, mensajes = [], chatVisto = leer("gda_chat_visto", 0), modoSalaCancion = "tocar";
function escucharChat() {
  if (!envivo?.sesion || chatSesion === envivo.sesion) return;
  pararChat();
  chatSesion = envivo.sesion;
  let primera = true;
  subChat = onSnapshot(query(collection(db, "salas", SALA_ID, "chat"), where("sesion", "==", chatSesion)), (snap) => {
    const ids = new Set(mensajes.map((m) => m.id));
    mensajes = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.creado?.seconds || 9e9) - (b.creado?.seconds || 9e9) || (a.t || 0) - (b.t || 0));
    pintarChat();
    // Mensajes que acaban de llegar (no los que ya estaban al entrar)
    const nuevos = primera ? [] : mensajes.filter((m) => !ids.has(m.id) && m.uid !== user.uid);
    primera = false;
    for (const m of nuevos) {
      mostrarFlotante(m);
      avisar(`${m.nombre} en el chat`, m.tipo === "sug" ? `Sugiere: ${m.texto}` : m.texto, "chat");
    }
  }, () => {});
}
function pararChat() { subChat?.(); subChat = null; chatSesion = null; mensajes = []; cerrarFlotantes(); pintarChat(); }

// ---------- Mensajes flotantes del chat ----------
// Cada mensaje nuevo aparece unos segundos encima de lo que estés viendo, con quién lo envió.
let flotanActivo = leer("gda_chat_flot", true);
const enProyector = () => !!document.fullscreenElement && !$("vivo").hidden;
function mostrarFlotante(m) {
  if (!flotanActivo || chatAbierto() || enProyector() || !sala) return;
  const caja = $("chatFlotan");
  const miembro = miembroPorId(m.uid) || { nombre: m.nombre };
  const dirige = sala?.rol === "dir";
  const tarjeta = document.createElement("div");
  tarjeta.className = "flot" + (m.tipo === "sug" ? " sug" : "");
  tarjeta.setAttribute("role", "status");
  tarjeta.innerHTML = `${avHTML(miembro, "mini-av")}
    <button class="flot-cuerpo" data-flot-abrir aria-label="Abrir el chat">
      <strong>${esc(m.nombre || "Alguien")}</strong>
      <span>${m.tipo === "sug" ? `♪ Sugiere: <b>${esc(m.texto)}</b>` : esc(m.texto)}</span>
    </button>
    ${m.tipo === "sug" && dirige && porId(m.cancionId) ? `<button class="chico principal flot-tocar" data-sug="${esc(m.cancionId)}">Tocar</button>` : ""}
    <button class="ib flot-x" data-flot-x aria-label="Cerrar aviso"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
  caja.prepend(tarjeta);
  while (caja.children.length > 3) caja.lastElementChild.remove();
  navigator.vibrate?.(40);
  let restante = m.tipo === "sug" ? 12000 : 7000, inicio = Date.now(), reloj;
  const quitar = () => { clearTimeout(reloj); tarjeta.classList.add("sale"); setTimeout(() => tarjeta.remove(), 250); };
  const correr = () => { inicio = Date.now(); reloj = setTimeout(quitar, restante); };
  tarjeta.addEventListener("pointerenter", () => { clearTimeout(reloj); restante -= Date.now() - inicio; });
  tarjeta.addEventListener("pointerleave", correr);
  tarjeta._quitar = quitar;
  correr();
}
function cerrarFlotantes() { const c = $("chatFlotan"); if (c) c.innerHTML = ""; }
$("chatFlotan").addEventListener("click", (e) => {
  const t = e.target.closest(".flot"); if (!t) return;
  const s = e.target.closest("[data-sug]");
  if (s) { tocarEnSala(s.dataset.sug); enviarChat(`Vamos con ${porId(s.dataset.sug)?.titulo}`); t._quitar?.(); return; }
  if (e.target.closest("[data-flot-x]")) { t._quitar?.(); return; }
  if (e.target.closest("[data-flot-abrir]")) { cerrarFlotantes(); abrirChat(); }
});
function pintarFlotActivo() {
  const b = $("chatFlotOn");
  b.setAttribute("aria-pressed", flotanActivo ? "true" : "false");
  b.textContent = flotanActivo ? "Avisos: sí" : "Avisos: no";
  b.title = flotanActivo ? "Los mensajes nuevos aparecen flotando en la pantalla" : "Los mensajes nuevos no aparecen flotando";
}
$("chatFlotOn").onclick = () => { flotanActivo = !flotanActivo; guardar("gda_chat_flot", flotanActivo); pintarFlotActivo(); if (!flotanActivo) cerrarFlotantes(); };
pintarFlotActivo();

// ---------- Botón flotante del chat (se puede arrastrar) ----------
const burbuja = $("chatBurbuja");
function pintarBurbuja() {
  const ver = !!sala && !!envivo?.activa && !chatAbierto() && !enProyector() && (!$("esc").hidden || !$("vivo").hidden || !$("dir").hidden);
  burbuja.hidden = !ver;
  if (!ver) return;
  const pos = leer("gda_burbuja", null);
  const w = innerWidth, h = innerHeight, tam = 56;
  const lado = pos?.lado === "izq" ? "izq" : "der";
  const y = Math.min(Math.max(70, pos ? pos.y * h : h - 190), h - tam - 16);
  burbuja.style.top = y + "px";
  burbuja.style.left = (lado === "izq" ? 12 : w - tam - 12) + "px";
}
{
  let arr = null;
  burbuja.addEventListener("pointerdown", (e) => {
    arr = { x: e.clientX, y: e.clientY, bx: burbuja.offsetLeft, by: burbuja.offsetTop, movio: false };
    burbuja.setPointerCapture(e.pointerId);
  });
  burbuja.addEventListener("pointermove", (e) => {
    if (!arr) return;
    const dx = e.clientX - arr.x, dy = e.clientY - arr.y;
    if (!arr.movio && Math.hypot(dx, dy) < 8) return;
    arr.movio = true; burbuja.classList.add("arrastra");
    burbuja.style.left = Math.min(Math.max(4, arr.bx + dx), innerWidth - 60) + "px";
    burbuja.style.top = Math.min(Math.max(60, arr.by + dy), innerHeight - 60) + "px";
  });
  const soltar = (e) => {
    if (!arr) return;
    const movio = arr.movio; arr = null; burbuja.classList.remove("arrastra");
    if (!movio) return;
    const centro = burbuja.offsetLeft + 28;
    guardar("gda_burbuja", { lado: centro < innerWidth / 2 ? "izq" : "der", y: burbuja.offsetTop / innerHeight });
    pintarBurbuja();
    burbuja.dataset.recien = "1"; setTimeout(() => delete burbuja.dataset.recien, 50);
  };
  burbuja.addEventListener("pointerup", soltar);
  burbuja.addEventListener("pointercancel", soltar);
  // Si se arrastró, el clic no abre el chat
  burbuja.addEventListener("click", (e) => { if (burbuja.dataset.recien) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  addEventListener("resize", pintarBurbuja);
  document.addEventListener("fullscreenchange", () => { pintarBurbuja(); if (enProyector()) cerrarFlotantes(); });
  // Mostrar u ocultar según la pantalla del En vivo que esté abierta
  const obs = new MutationObserver(pintarBurbuja);
  ["esc", "vivo", "dir", "chat"].forEach((id) => $(id) && obs.observe($(id), { attributes: true, attributeFilter: ["hidden"] }));
}
const chatAbierto = () => !$("chat").hidden;
function pintarChat() {
  const sinLeer = mensajes.filter((m) => m.uid !== user?.uid && (m.t || 0) > chatVisto).length;
  document.querySelectorAll(".chat-n").forEach((b) => (b.textContent = sinLeer && !chatAbierto() ? sinLeer : ""));
  if (!chatAbierto()) return;
  const dirige = sala?.rol === "dir";
  const lista = $("chatLista");
  const abajo = lista.scrollTop + lista.clientHeight >= lista.scrollHeight - 30;
  lista.innerHTML = mensajes.map((m) => {
    const mio = m.uid === user.uid;
    const hora = m.t ? new Date(m.t).toLocaleTimeString("es", { hour: "numeric", minute: "2-digit" }) : "";
    if (m.tipo === "sug") {
      const en = salaLista.some((b) => b.id === m.cancionId) || (envivo?.lista || []).some((b) => b.id === m.cancionId);
      return `<div class="msg sug ${mio ? "mio" : ""}"><small>${esc(m.nombre)} · ${hora}</small><div class="burbuja"><span class="sug-t">♪ Sugiere: <strong>${esc(m.texto)}</strong></span>
        ${dirige && porId(m.cancionId) ? `<button class="chico principal" data-sug="${esc(m.cancionId)}">${en ? "Ir a ella" : "Tocar ahora"}</button>` : ""}</div></div>`;
    }
    return `<div class="msg ${mio ? "mio" : ""}"><small>${mio ? "Tú" : esc(m.nombre)} · ${hora}</small><div class="burbuja">${esc(m.texto)}</div></div>`;
  }).join("") || `<p class="hint chat-vacio">Aún no hay mensajes. Escribe algo o sugiere una canción.</p>`;
  if (abajo || mensajes[mensajes.length - 1]?.uid === user.uid) lista.scrollTop = lista.scrollHeight;
  chatVisto = Math.max(chatVisto, ...mensajes.map((m) => m.t || 0));
  guardar("gda_chat_visto", chatVisto);
}
async function enviarChat(texto, extra = {}) {
  texto = String(texto || "").trim().slice(0, 300);
  if (!texto || !envivo?.sesion) return;
  try { await addDoc(collection(db, "salas", SALA_ID, "chat"), { sesion: envivo.sesion, uid: user.uid, nombre: perfil.nombre, texto, tipo: "msg", t: Date.now(), creado: serverTimestamp(), ...extra }); }
  catch (e) { fallo(e, "No se pudo enviar el mensaje."); }
}
function abrirChat() { cerrarFlotantes(); $("chat").hidden = false; pintarChat(); setTimeout(() => { $("chatLista").scrollTop = $("chatLista").scrollHeight; }, 30); }
$("chatCerrar").onclick = () => { $("chat").hidden = true; pintarChat(); };
document.addEventListener("click", (e) => { if (e.target.closest(".btn-chat")) abrirChat(); });
$("chatForm").addEventListener("submit", (e) => { e.preventDefault(); enviarChat($("chatTexto").value); $("chatTexto").value = ""; });
const RAPIDOS_BASE = ["Repitamos el coro", "Más lento", "Más rápido", "No tengo sonido en el monitor", "Listo ✓"];
const rapidosDe = () => (Array.isArray(ministerio?.rapidos) && ministerio.rapidos.length ? ministerio.rapidos : RAPIDOS_BASE);
function pintarRapidos() { if (!$("chatRapidos")) return; $("chatRapidos").innerHTML = rapidosDe().map((t) => `<button type="button" data-rapido="${esc(t)}">${esc(t)}</button>`).join(""); }
pintarRapidos();
document.querySelector(".chat-rapidos")?.addEventListener("click", (e) => { const b = e.target.closest("[data-rapido]"); if (b) enviarChat(b.dataset.rapido); });
$("chatSugerir").onclick = () => { modoSalaCancion = "sugerir"; abrirSalaCancion(); };
$("chatLista").addEventListener("click", (e) => { const b = e.target.closest("[data-sug]"); if (b) { tocarEnSala(b.dataset.sug); enviarChat(`Vamos con ${porId(b.dataset.sug)?.titulo}`); } });

// Pantalla de quien mira
// Salas nuevas traen su propia lista; las antiguas solo la cadena
const origenSala = () => (Array.isArray(salaDatos.lista) ? "__sala" : salaDatos.cadenaId);
function escuchar() {
  unsub?.();
  unsub = onSnapshot(doc(db, "salas", sala.codigo), (s) => {
    const d = s.data() || {};
    const antesIdx = salaDatos.idx, antesLista = JSON.stringify(salaDatos.lista || []);
    salaDatos = d;
    $("vinfo").textContent = "En vivo" + (d.cancion ? ` · ${d.cancion}` : "");
    $("vparte").textContent = d.parte || d.cancion || "Esperando al director…";
    $("vparte").classList.toggle("final", /^final/i.test(d.parte || ""));
    const nuevoTexto = d.parte ? d.texto || "" : "";
    if ($("vparte").dataset.ult !== (d.parte || d.cancion || "") + nuevoTexto) fundido();
    $("vparte").dataset.ult = (d.parte || d.cancion || "") + nuevoTexto;
    $("vtexto").textContent = nuevoTexto;
    $("vsig").textContent = d.siguiente ? `Sigue: ${d.siguiente}` : "";
    $("vcuerpo").scrollTop = 0;
    const av = d.aviso || "";
    $("vaviso").textContent = av;
    if (av && av !== ultimoAviso) { try { navigator.vibrate?.(200); } catch {} }
    ultimoAviso = av;
    $("vhoja").hidden = !cancionesDe(origenSala()).length;
    if (entrarAHoja && cancionesDe(origenSala()).length) { entrarAHoja = false; vivo.hidden = true; abrirEscenario(origenSala(), d.idx || 0, true); return; }
    if (escena.siguiendo && !$("esc").hidden) {
      if ((d.idx !== antesIdx && typeof d.idx === "number") || JSON.stringify(d.lista || []) !== antesLista) { escena.idx = d.idx || 0; pintarEscena(); }
      else { pintarSigue(); marcarParte(); }
    }
  }, () => aviso("Se perdió la conexión con la sala"));
}
const FONDOS = [
  ["Negro", "#000"],
  ["Azul noche", "radial-gradient(circle at 30% 20%, #1d2b6b, #070b1f 70%)"],
  ["Morado", "linear-gradient(150deg, #2b1055, #0c0620 75%)"],
  ["Amanecer", "linear-gradient(160deg, #3a1c3f, #7a2e2e 55%, #c46a2b)"],
  ["Bosque", "radial-gradient(circle at 70% 80%, #12452f, #04140d 70%)"],
  ["Aurora en movimiento", "mov:aurora"],
  ["Luz suave en movimiento", "mov:luz"],
  ["Imagen…", null]
];
let fondoImagen = null;
try { fondoImagen = localStorage.getItem("gda_vimagen"); } catch {}
function aplicarPrefs() {
  vivo.style.setProperty("--col", leer("gda_vcolor", "#ffffff"));
  vivo.style.setProperty("--f", leer("gda_vtam", 1));
  const i = leer("gda_vfondo", 0);
  const f = FONDOS[i] || FONDOS[0];
  const mov = typeof f[1] === "string" && f[1].startsWith("mov:") ? f[1].slice(4) : "";
  vivo.classList.toggle("mov-aurora", mov === "aurora");
  vivo.classList.toggle("mov-luz", mov === "luz");
  vivo.style.background = mov ? "#04050d" : f[1] === null ? (fondoImagen ? `linear-gradient(rgba(0,0,0,.55), rgba(0,0,0,.55)), url("${fondoImagen}") center/cover` : "#000") : f[1];
  $("vfondo").textContent = `Fondo: ${f[0].replace("…", "").replace(" en movimiento", "")}`;
  // Logo del ministerio como marca de agua (se puede apagar)
  const logo = ministerio?.logo || "";
  const verLogo = !!logo && leer("gda_vlogo", true);
  $("vlogo").hidden = !verLogo; if (verLogo) $("vlogo").src = logo;
  $("vlogoBtn").hidden = !logo;
  $("vlogoBtn").setAttribute("aria-pressed", verLogo);
}
$("vimagen").addEventListener("change", (e) => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    // Se achica la imagen para guardarla en este dispositivo
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1600 / Math.max(img.width, img.height));
      const cv = document.createElement("canvas"); cv.width = img.width * k; cv.height = img.height * k;
      cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
      fondoImagen = cv.toDataURL("image/jpeg", 0.8);
      try { localStorage.setItem("gda_vimagen", fondoImagen); } catch { aviso("La imagen se usará solo mientras la app esté abierta"); }
      guardar("gda_vfondo", FONDOS.length - 1); aplicarPrefs();
    };
    img.src = rd.result;
  };
  rd.readAsDataURL(f);
});
// Transición suave al cambiar de parte
function fundido() {
  const v = $("vcuerpo").querySelector(".vin");
  v.classList.remove("entra"); void v.offsetWidth; v.classList.add("entra");
}
// En pantalla completa, la barra se oculta sola y vuelve al mover el mouse o tocar
let ocultarBarra = null;
function mostrarBarra() {
  vivo.classList.remove("sin-barra");
  clearTimeout(ocultarBarra);
  if (document.fullscreenElement) ocultarBarra = setTimeout(() => vivo.classList.add("sin-barra"), 3000);
}
vivo.addEventListener("pointermove", mostrarBarra);
vivo.addEventListener("pointerdown", mostrarBarra);
document.addEventListener("fullscreenchange", mostrarBarra);
vivo.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.c) { guardar("gda_vcolor", b.dataset.c); aplicarPrefs(); }
  if (b.id === "vmas" || b.id === "vmenos") {
    const t = Math.min(2, Math.max(0.5, +leer("gda_vtam", 1) + (b.id === "vmas" ? 0.15 : -0.15)));
    guardar("gda_vtam", +t.toFixed(2)); aplicarPrefs();
  }
  if (b.id === "vlogoBtn") { guardar("gda_vlogo", !leer("gda_vlogo", true)); aplicarPrefs(); return; }
  if (b.id === "vfondo") {
    const n = (leer("gda_vfondo", 0) + 1) % FONDOS.length;
    if (FONDOS[n][1] === null && !fondoImagen) { $("vimagen").click(); return; }
    guardar("gda_vfondo", n); aplicarPrefs();
  }
  if (b.id === "vcompleta") {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else (vivo.requestFullscreen || vivo.webkitRequestFullscreen)?.call(vivo)?.catch?.(() => aviso("Este navegador no permite pantalla completa"));
  }
  if (b.id === "vhoja" && cancionesDe(origenSala()).length) { vivo.hidden = true; abrirEscenario(origenSala(), salaDatos.idx || 0, true); }
  if (b.id === "vsalir") salirSala();
});

// Panel del director
// Partes reales de la canción actual (según CORO:, ESTROFA 1:, etc. en la letra)
const partesActuales = (canc) => (canc[cancIdx] ? partesDe(canc[cancIdx].letra) : []);
function siguienteNombre(canc) {
  const pts = partesActuales(canc);
  if (parteIdx + 1 < pts.length) return pts[parteIdx + 1].nombre;
  return canc[cancIdx + 1] ? `Canción ${cancIdx + 2}: ${canc[cancIdx + 1].c.titulo}` : "";
}
function pintarPartesDir(canc) {
  const s = canc[cancIdx];
  if (!s) return `<p class="hint">Aún no hay canciones. Toca <b>＋ Otra canción</b> en la pestaña Canciones.</p>`;
  const pts = partesActuales(canc);
  const prim = (t) => esc((t.split("\n").find((x) => x.trim()) || "").slice(0, 46));
  return `
    ${pts.length ? `<div class="dorden">
      <button data-pi="-1" class="${parteIdx === -1 ? "on" : ""}"><strong>Título</strong><span>Solo el nombre de la canción</span></button>
      ${pts.map((p, i) => `<button data-pi="${i}" class="${i === parteIdx ? "on" : ""}" style="--pc:${p.color}"><strong><span class="h-ab">${esc(p.abrev)}</span>${esc(p.nombre)}</strong><span>${prim(p.texto) || "Instrumental"}</span></button>`).join("")}
    </div>` : `<p class="hint">Esta canción no tiene partes marcadas. Edítala y usa <b>Agregar parte</b> para que aparezcan aquí en orden. Mientras tanto usa los botones de abajo.</p>`}
    <details class="dmas" ${pts.length ? "" : "open"}><summary>Otras partes y botones propios</summary>
    <div class="dpartes">${PARTES.map((p) => `<button data-p="${esc(p)}" class="${parteIdx < 0 && p === ahora.parte ? "on" : ""}">${esc(p)}</button>`).join("")}
      ${botones.map((p, i) => `<span class="cus"><button data-p="${esc(p)}">${esc(p)}</button><button data-xc="${i}" aria-label="Quitar botón">✕</button></span>`).join("")}</div>
    <div class="dnuevo"><input id="cust" maxlength="60" placeholder="Botón nuevo (ej. Intro: Llegó el tiempo)"><button id="addCust">Agregar</button></div>
    </details>`;
}
// Ir a una parte de la canción actual (-1 = solo el título)
function irParte(i, { sinMover = false } = {}) {
  const canc = cancionesDe(sala.cadId);
  const s = canc[cancIdx];
  if (!s) return;
  const pts = partesDe(s.letra);
  parteIdx = Math.max(-1, Math.min(i, pts.length - 1));
  const p = pts[parteIdx];
  enviarEstado({ cancion: s.c.titulo, parte: p ? p.nombre : "", texto: p ? p.texto.slice(0, 2900) : "", idx: cancIdx, parteIdx, siguiente: siguienteNombre(canc), ...(parteIdx >= 0 ? { tocadas: arrayUnion(s.c.id) } : {}) });
  if (dirigiendo()) {
    if (escena.idx !== cancIdx) { escena.idx = cancIdx; pintarEscena(); }
    else if (sinMover) { resaltarSinMover(parteIdx); pintarSigue(); }
    else { marcarParte(); pintarSigue(); }
  }
}
// Resalta una parte en la hoja del director sin moverle la pantalla (cuando él mismo se está desplazando)
function resaltarSinMover(i) {
  const hojaEl = $("escHoja");
  hojaEl.querySelectorAll(".h-bloque.actual").forEach((b) => b.classList.remove("actual"));
  hojaEl.querySelector(`.h-bloque[data-parte="${i}"]`)?.classList.add("actual");
  $("escChips").querySelectorAll("[data-chip]").forEach((b) => b.classList.toggle("on", +b.dataset.chip === i));
}
function irCancionDir(i, alFinal = false) {
  const canc = cancionesDe(sala.cadId);
  if (i < 0 || i >= canc.length) return;
  cancIdx = i;
  irParte(alFinal ? partesDe(canc[i].letra).length - 1 : -1);
}
function pasoDir(d) {
  const canc = cancionesDe(sala.cadId);
  const n = partesActuales(canc).length;
  if (d > 0) { if (parteIdx + 1 < n) irParte(parteIdx + 1); else irCancionDir(cancIdx + 1); }
  else { if (parteIdx > -1) irParte(parteIdx - 1); else irCancionDir(cancIdx - 1, true); }
}
// Pedal o teclado para el director: AvPág/→/espacio = siguiente, RePág/← = anterior
document.addEventListener("keydown", (e) => {
  if (dir.hidden || !$("esc").hidden || !sala || sala.rol !== "dir" || e.target.matches?.("input, textarea, select")) return;
  if (["PageDown", "ArrowRight", "ArrowDown", " "].includes(e.key)) { e.preventDefault(); pasoDir(1); }
  if (["PageUp", "ArrowLeft", "ArrowUp"].includes(e.key)) { e.preventDefault(); pasoDir(-1); }
});

let pestanaDir = "partes";
function pintarDir() {
  if (!sala || sala.rol !== "dir") return;
  const canc = cancionesDe(sala.cadId);
  const foco = document.activeElement?.id;
  const val = { cust: $("cust")?.value || "", custA: $("custA")?.value || "" };
  const actual = canc[cancIdx];
  const sig = siguienteNombre(canc);
  const pts = partesActuales(canc);
  const tab = (id, txt) => `<button role="tab" data-tab="${id}" aria-selected="${pestanaDir === id}">${txt}</button>`;
  let cuerpo = "";
  if (pestanaDir === "partes") cuerpo = pintarPartesDir(canc);
  if (pestanaDir === "canciones") cuerpo = `
    <div class="dcanc">${canc.map((s, i) => `<button data-dc="${i}" class="${i === cancIdx ? "on" : ""}"><span class="num">${i + 1}</span><span class="t">${esc(s.c.titulo)}</span>${s.c.tono ? `<small>${esc(tonoTranspuesto(s.c.tono, s.semis, notacion))}</small>` : ""}</button>`).join("") || `<p class="hint">Aún no hay canciones.</p>`}</div>
    ${sala.cadId === "__sala" ? `<button id="dotra" class="dotra">＋ Otra canción del repertorio</button>` : ""}`;
  if (pestanaDir === "equipo") {
    const ay = envivo?.ayudantes || [];
    const con = new Map(conectados().map((p) => [p.uid, p]));
    const gente = miembros.filter((m) => m.id !== user.uid && ["director", "musico", "miembro", "corista", "multimedia"].includes(m.rol))
      .sort((a, b) => (con.has(b.id) - con.has(a.id)) || String(a.nombre).localeCompare(String(b.nombre), "es"));
    const MODO = { sigue: "Siguiendo", pasa: "Pasando canciones", dirige: "Dirigiendo" };
    cuerpo = `<p class="hint"><b>${con.size}</b> ${con.size === 1 ? "persona conectada" : "personas conectadas"} contigo. Con <b>Dar permiso</b>, esa persona también puede pasar las canciones (le aparece <b>Pasar yo</b>).</p>
      <div class="lista">${gente.map((m) => { const p = con.get(m.id); return `<div class="miembro ${p ? "" : "fuera"}">${avHTML(m, "av", `<i class="pres ${p ? "si" : ""}" aria-hidden="true"></i>`)}
        <span class="info"><strong>${esc(m.nombre)}</strong><span class="meta">${p ? MODO[p.modo] || "Conectado" : "No conectado"} · ${esc((m.instrumentos || []).join(", ") || ROLES[m.rol] || "")}</span></span>
        <button class="chico ${ay.includes(m.id) ? "principal" : ""}" data-ayu="${m.id}" aria-pressed="${ay.includes(m.id)}">${ay.includes(m.id) ? "Puede pasar ✓" : "Dar permiso"}</button></div>`; }).join("") || `<p class="hint">No hay más personas en el equipo.</p>`}</div>`;
  }
  if (pestanaDir === "avisos") cuerpo = `
    <div class="dpartes">${AVISOS.map((x) => `<button data-a="${esc(x)}" class="${x === avisoActual ? "on" : ""}">${esc(x)}</button>`).join("")}
      ${avisosCus.map((x, i) => `<span class="cus"><button data-a="${esc(x)}" class="${x === avisoActual ? "on" : ""}">${esc(x)}</button><button data-xa="${i}" aria-label="Quitar aviso">✕</button></span>`).join("")}</div>
    <div class="dnuevo"><input id="custA" maxlength="60" placeholder="Aviso nuevo (ej. Entra la trompeta)"><button id="addAviso">Agregar</button></div>
    <div class="dfin"><button id="dquitarAviso" class="suave">Quitar aviso</button><button id="dlimpiar" class="suave">Pantalla en negro</button></div>`;
  dir.innerHTML = `
    <div class="dcab">
      <div class="dtop"><div><small class="destado"><span class="punto-vivo"></span><span>${sala.ayudante ? "Pasando canciones" : "En vivo"}</span><span class="dcon">${conectados().length} ${conectados().length === 1 ? "conectado" : "conectados"}</span></small><strong class="dactual">${actual ? `${cancIdx + 1}. ${esc(actual.c.titulo)}` : "Sin canción"}</strong>
        <span class="dparte">${esc(ahora.parte || (actual ? "Título" : ""))}${avisoActual ? ` · Aviso: ${esc(avisoActual)}` : ""}</span></div>
        <span class="dtop-acc"><button class="btn-chat chico" aria-label="Abrir el chat">Chat<b class="chat-n"></b></button>${sala.ayudante ? `<button id="dsoltar" class="chico">Dejar de pasar</button>` : `<button id="dsalir" class="peligro chico">Terminar</button>`}</span></div>
      <div class="segm dtabs" role="tablist">${tab("partes", `Partes${pts.length ? ` (${pts.length})` : ""}`)}${tab("canciones", `Canciones (${canc.length})`)}${tab("avisos", "Avisos")}${sala.ayudante ? "" : tab("equipo", `Equipo (${conectados().length})`)}</div>
    </div>
    <div class="dcuerpo">${cuerpo}</div>
    <div class="dbarra">
      <button id="dant" class="ib" aria-label="Anterior" ${cancIdx === 0 && parteIdx < 0 ? "disabled" : ""}>${ico("izq")}</button>
      <button id="dsig" class="principal" ${sig ? "" : "disabled"}>Siguiente<small>${esc(sig || "Fin")}</small></button>
      <button id="dtocar">Mi hoja</button>
    </div>`;
  if ($("cust")) $("cust").value = val.cust;
  if ($("custA")) $("custA").value = val.custA;
  if (foco && $(foco)) $(foco).focus();
}
async function enviarEstado(o) {
  ahora = { cancion: o.cancion, parte: o.parte };
  o = { parteIdx: null, siguiente: "", ...o };
  avisoActual = "";
  pintarDir();
  try { await setDoc(doc(db, "salas", sala.codigo), { ...o, aviso: "", por: user.uid, porNombre: perfil.nombre, actualizado: serverTimestamp() }, { merge: true }); }
  catch (e) { fallo(e, "No se pudo enviar. Revisa tu internet."); }
}
async function enviarAviso(txt) {
  avisoActual = txt;
  pintarDir();
  try { await setDoc(doc(db, "salas", sala.codigo), { aviso: txt, por: user.uid, porNombre: perfil.nombre, actualizado: serverTimestamp() }, { merge: true }); }
  catch (e) { fallo(e, "No se pudo enviar el aviso."); }
}
dir.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  if (b.id === "dsalir") { preguntar("Se cierra el En vivo para todos los que están conectados.", { titulo: "¿Terminar el En vivo?", si: "Terminar para todos", peligro: true }).then((s) => s && salirSala()); return; }
  if (b.id === "dtocar") { dir.hidden = true; abrirEscenario(sala.cadId, cancIdx); return; }
  if (b.id === "dotra") { modoSalaCancion = "tocar"; return abrirSalaCancion(); }
  if (d.ayu) { const ay = envivo?.ayudantes || []; return cambiarAyudante(d.ayu, !ay.includes(d.ayu)); }
  if (b.id === "dsoltar") return volverASeguir();
  if (d.tab) { pestanaDir = d.tab; pintarDir(); dir.querySelector(".dcuerpo").scrollTop = 0; return; }
  const canc = cancionesDe(sala.cadId);
  if (d.dc !== undefined) { pestanaDir = "partes"; irCancionDir(+d.dc); }
  if (d.pi !== undefined) irParte(+d.pi);
  if (b.id === "dsig") pasoDir(1);
  if (b.id === "dant") pasoDir(-1);
  if (d.p !== undefined) {
    const s = canc[cancIdx];
    const pts = s ? partesDe(s.letra) : [];
    const k = claveParte(d.p);
    const i = pts.findIndex((p) => p.clave === k);
    if (i >= 0) return irParte(i);
    parteIdx = -1;
    enviarEstado({ cancion: s?.c.titulo || ahora.cancion || "", parte: d.p, texto: s ? extraer(s.letra, d.p) : "", idx: cancIdx });
  }
  if (d.xc !== undefined) { botones.splice(+d.xc, 1); guardar("gda_botones", botones); pintarDir(); }
  if (b.id === "addCust") { const v = $("cust").value.trim(); if (v) { botones.push(v); guardar("gda_botones", botones); $("cust").value = ""; pintarDir(); } }
  if (d.a !== undefined) enviarAviso(avisoActual === d.a ? "" : d.a);
  if (d.xa !== undefined) { avisosCus.splice(+d.xa, 1); guardar("gda_avisos", avisosCus); pintarDir(); }
  if (b.id === "addAviso") { const v = $("custA").value.trim(); if (v) { avisosCus.push(v); guardar("gda_avisos", avisosCus); $("custA").value = ""; pintarDir(); } }
  if (b.id === "dquitarAviso") enviarAviso("");
  if (b.id === "dlimpiar") { parteIdx = -1; enviarEstado({ cancion: "", parte: "", texto: "" }); }
});

$("btnVivo").onclick = () => {
  if (sala) return abrirSala();
  if (!esDirector()) return unirse();
  // Administrador: si ya hay un En vivo, puede verlo o tomar la dirección
  const hay = envivo?.activa;
  $("btnCrearSala").textContent = hay ? (envivo.dueno === user.uid ? "Volver a dirigir" : `Tomar la dirección (ahora dirige ${envivo.director || "otra persona"})`) : "Empezar En vivo";
  $("btnSoloVer").hidden = !hay;
  $("vivoCadena").closest("label").hidden = !!hay;
  const sel = $("vivoCadena");
  sel.innerHTML = `<option value="">Ninguna cadena: elegir canciones en vivo</option>` + cadenas.map((k) => `<option value="${k.id}">Cadena: ${esc(k.nombre || "sin nombre")} (${contarCanciones(k)})</option>`).join("");
  const prox = eventos.find((e) => e.fecha >= hoyISO() && e.cadenaId);
  sel.value = cadenaAbierta || prox?.cadenaId || cadenas[0]?.id || "";
  $("dlgVivo").showModal();
};
$("btnCrearSala").onclick = () => { $("dlgVivo").close(); envivo?.activa ? tomarDireccion() : crearSala(); };
$("btnSoloVer").onclick = unirse;

// ---------- Conexión ----------
// (La etiqueta "Sin conexión" de arriba se reemplazó por el aviso de conexión, ver pintarConexion)

// Versión nueva: el service worker se actualiza solo; se avisa para recargar
if ("serviceWorker" in navigator) {
  const habia = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js").then((reg) => {
    setInterval(() => reg.update().catch(() => {}), 20 * 60 * 1000);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
  }).catch(() => {});
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (habia) $("nuevaVersion").hidden = false; });
}
$("btnActualizar").onclick = () => location.reload();
