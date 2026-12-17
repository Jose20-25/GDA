// Copia de seguridad: todo el repertorio, cadenas y agenda en un archivo .json
export function armarRespaldo({ ministerio, canciones, cadenas, eventos, miembros }) {
  const limpio = (o) => JSON.parse(JSON.stringify(o, (k, v) => (v && typeof v === "object" && "seconds" in v && "nanoseconds" in v ? new Date(v.seconds * 1000).toISOString() : v)));
  return limpio({
    app: "GDA Alabanza", version: 1, fecha: new Date().toISOString(), ministerio: ministerio?.nombre || "",
    canciones, cadenas, eventos,
    equipo: miembros.map((m) => ({ id: m.id, nombre: m.nombre, email: m.email, rol: m.rol, instrumentos: m.instrumentos || [] }))
  });
}
export function leerRespaldo(texto) {
  const d = JSON.parse(texto);
  if (d.app !== "GDA Alabanza" || !Array.isArray(d.canciones)) throw new Error("Este archivo no es una copia de GDA.");
  return d;
}
