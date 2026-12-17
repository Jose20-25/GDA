// Prepara la versión que se publica: junta y comprime el código en la carpeta "www".
// Uso: node construir.mjs   (lo hace solo publicar.bat). Necesita esbuild: npm install --no-save esbuild@0.24.2
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const esbuild = await import(process.env.GDA_ESBUILD || "esbuild");
const RAIZ = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const SALIDA = process.env.GDA_SALIDA || path.join(RAIZ, "www");
const NO_COPIAR = new Set(["www", "node_modules", "_to_delete", ".git", ".firebase"]);
const COPIAR_EXT = /\.(html|json|png|jpg|jpeg|svg|ico|webp|woff2|txt|webmanifest)$/i;
const NO_COPIAR_ARCH = new Set(["firebase.json", "package.json", "package-lock.json", ".firebaserc"]);

// Se empieza de cero para que no queden archivos de versiones anteriores
try { fs.rmSync(SALIDA, { recursive: true, force: true }); } catch {}
fs.mkdirSync(SALIDA, { recursive: true });

// 1) JavaScript: un archivo por página, con las partes que se cargan al usarse (importar PDF, cancionero…) aparte
const js = await esbuild.build({
  entryPoints: ["app.js", "invitado.js", "pedir.js"].map((f) => path.join(RAIZ, f)),
  bundle: true, splitting: true, format: "esm", minify: true, outdir: SALIDA,
  chunkNames: "c/[name]-[hash]", external: ["https://*"], target: ["es2020", "safari15"],
  legalComments: "none", charset: "utf8", metafile: true, logLevel: "warning"
});
// 2) Estilos: solo se comprimen (las fuentes siguen en "fuentes/")
await esbuild.build({ entryPoints: [path.join(RAIZ, "style.css")], minify: true, outfile: path.join(SALIDA, "style.css"), bundle: false, logLevel: "warning", target: ["safari15"] });

// 3) Archivos que van tal cual: páginas, íconos, fuentes, pantallas de inicio
function copiar(dir, rel = "") {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (NO_COPIAR.has(e.name) || e.name.startsWith(".")) continue;
    const de = path.join(dir, e.name), a = path.join(SALIDA, rel, e.name);
    if (e.isDirectory()) { fs.mkdirSync(a, { recursive: true }); copiar(de, path.join(rel, e.name)); }
    else if (COPIAR_EXT.test(e.name) && !NO_COPIAR_ARCH.has(e.name)) fs.copyFileSync(de, a);
  }
}
copiar(RAIZ);

// 4) Service worker con la lista exacta de archivos y un nombre de caché que cambia con cada versión
const todos = [];
(function listar(dir, rel = "") {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) listar(path.join(dir, e.name), r); else if (r !== "sw.js" && !r.startsWith("splash/") && !/LICENCIA/i.test(r)) todos.push(r);
  }
})(SALIDA);
// Solo lo que la app usa (no los archivos viejos que pudieran quedar en www)
const usados = new Set([...Object.keys(js.metafile.outputs).map((f) => path.relative(SALIDA, path.resolve(f)).split(path.sep).join("/")), "style.css", "index.html", "invitado.html", "pedir.html", "manifest.json", "fuentes/fraunces.woff2", "icon-192.png", "icon-512.png", "apple-touch-icon.png"]);
const lista = todos.filter((f) => usados.has(f)).sort();
const huella = crypto.createHash("sha256");
for (const f of lista) huella.update(f).update(fs.readFileSync(path.join(SALIDA, f)));
const version = (fs.readFileSync(path.join(RAIZ, "app.js"), "utf8").match(/VERSION_APP = "([^"]+)"/) || [])[1] || "v";
const sw = fs.readFileSync(path.join(RAIZ, "sw.js"), "utf8")
  .replace(/const CACHE = "[^"]*";/, `const CACHE = "gda-${version}-${huella.digest("hex").slice(0, 8)}";`)
  .replace(/const ARCHIVOS = \[[^\]]*\];/, `const ARCHIVOS = ${JSON.stringify(["./", ...lista])};`);
fs.writeFileSync(path.join(SALIDA, "sw.js"), sw);

const kb = (f) => (fs.statSync(path.join(SALIDA, f)).size / 1024).toFixed(0);
console.log(`Listo: ${version}, ${lista.length} archivos en www. app.js ${kb("app.js")} KB, style.css ${kb("style.css")} KB`);
