// Página pública para pedir canciones. Solo puede crear pedidos con el enlace (token) vigente del ministerio.
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js";
import { getFirestore, collection, addDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const $ = (id) => document.getElementById(id);
const token = new URLSearchParams(location.search).get("t") || "";
const db = getFirestore(initializeApp(firebaseConfig));
const f = $("formPedir");
const error = (t) => { $("pedirError").textContent = t; $("pedirError").hidden = !t; };

if (!/^[a-f0-9]{24}$/.test(token)) { f.innerHTML = `<p class="hint">Este enlace no está completo. Pide el enlace correcto al equipo de alabanza.</p>`; }

f.addEventListener("submit", async (e) => {
  e.preventDefault();
  const titulo = f.titulo.value.trim();
  if (!titulo) { error("Escribe el nombre de la canción."); f.titulo.focus(); return; }
  const enlace = f.enlace.value.trim();
  if (enlace && !/^https?:\/\//i.test(enlace)) { error("El enlace debe empezar con https://"); f.enlace.focus(); return; }
  error(""); $("pedirOk").disabled = true; $("pedirOk").textContent = "Enviando…";
  const datos = { token, titulo: titulo.slice(0, 100), creado: serverTimestamp() };
  for (const [k, max] of [["artista", 100], ["nombre", 60], ["enlace", 300], ["comentario", 300]]) { const v = f[k].value.trim(); if (v) datos[k] = v.slice(0, max); }
  try {
    await addDoc(collection(db, "peticiones"), datos);
    f.hidden = true; $("pedirGracias").hidden = false;
  } catch (err) {
    error(err?.code === "permission-denied" ? "Este enlace ya no recibe pedidos. Pide el enlace nuevo al equipo de alabanza." : "No se pudo enviar. Revisa tu conexión e inténtalo otra vez.");
  } finally { $("pedirOk").disabled = false; $("pedirOk").textContent = "Enviar pedido"; }
});
$("pedirOtra").onclick = () => { f.reset(); f.hidden = false; $("pedirGracias").hidden = true; f.titulo.focus(); };
