// Vista para invitados: ve una cadena compartida sin necesitar cuenta
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js";
import { getFirestore, doc, getDoc } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";
import { hojaHTML, tonoTranspuesto, tieneAcordes } from "./acordes.js";
import { $, esc } from "./util.js";

const db = getFirestore(initializeApp(firebaseConfig));
const token = new URLSearchParams(location.search).get("c") || "";
let datos = null, acordes = true, fs = 1;
try { fs = +localStorage.getItem("gda_inv_fs") || 1; } catch {}

function pintar() {
  const items = datos.items || [];
  const conAc = datos.acordes && acordes;
  let n = 0;
  $("invIndice").innerHTML = items.filter((x) => x.t === "c").map((x, i) => `<a href="#c${i + 1}">${i + 1}. ${esc(x.titulo)}</a>`).join("");
  $("invCuerpo").innerHTML = items.map((x) => {
    if (x.t === "c") {
      n++;
      const tono = x.tono ? tonoTranspuesto(x.tono, x.semis || 0, "auto") : "";
      return `<section class="inv-cancion" id="c${n}">
        <h2>${n}. ${esc(x.titulo)}</h2>
        <p class="meta">${[x.artista, conAc && tono ? `Tono: ${tono}` : "", x.bpm ? `${x.bpm} bpm` : ""].filter(Boolean).map(esc).join(" · ")}</p>
        <div class="hoja ${conAc && tieneAcordes(x.letra) ? "" : "sin-ac"}" style="--fs:${fs}">${hojaHTML(x.letra, { acordes: conAc, semis: x.semis || 0, tono: x.tono || "" })}</div>
      </section>`;
    }
    if (x.t === "e") return `<h2 class="inv-enc">${esc(x.texto)}</h2>`;
    if (x.t === "r") return `<p class="inv-mom">Cambio de ritmo: ${esc(x.texto)}</p>`;
    if (x.t === "m") return `<p class="inv-mom">${esc(x.texto)}${x.min ? ` · ${x.min} min` : ""}</p>`;
    return "";
  }).join("");
  $("invAc").hidden = !datos.acordes;
  $("invAc").setAttribute("aria-pressed", acordes);
}
async function cargar() {
  if (!/^[a-z0-9]{8,40}$/.test(token)) { $("invEstadoTxt").textContent = "Este enlace no es válido. Pide uno nuevo a quien te lo mandó."; return; }
  try {
    const s = await getDoc(doc(db, "publicas", token));
    if (!s.exists()) { $("invEstadoTxt").textContent = "Este enlace ya no está activo. Pide uno nuevo a quien te lo mandó."; return; }
    datos = s.data();
    document.title = `${datos.nombre} · ${datos.ministerio || "GDA"}`;
    $("invTit").textContent = datos.nombre;
    if (datos.ministerio) $("invMin").textContent = datos.ministerio;
    $("invEstadoTxt").hidden = true;
    $("invCtl").hidden = false;
    pintar();
  } catch (e) {
    console.error(e);
    $("invEstadoTxt").textContent = "No se pudo abrir la cadena. Revisa tu conexión e intenta de nuevo.";
  }
}
$("invAc").onclick = () => { acordes = !acordes; pintar(); };
$("invMenos").onclick = () => { fs = Math.max(0.7, +(fs - 0.1).toFixed(2)); try { localStorage.setItem("gda_inv_fs", fs); } catch {} pintar(); };
$("invMas").onclick = () => { fs = Math.min(2, +(fs + 0.1).toFixed(2)); try { localStorage.setItem("gda_inv_fs", fs); } catch {} pintar(); };
cargar();
