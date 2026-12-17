// PDF de una cadena (se carga jsPDF solo cuando hace falta)
import { analizar } from "./acordes.js";

async function cargarJsPdf() {
  if (!window.jspdf) {
    await new Promise((ok, mal) => {
      const s = document.createElement("script");
      s.src = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";
      s.onload = ok; s.onerror = mal;
      document.head.appendChild(s);
    });
  }
  return window.jspdf.jsPDF;
}
export async function crearPdf(l, { titulo, conAcordes, etiquetas }) {
  const JsPDF = await cargarJsPdf();
  const pdf = new JsPDF({ unit: "mm", format: "letter" });
  const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight();
  const M = 18, cx = W / 2, ancho = W - 2 * M;
  let y = M;
  const hueco = (h) => { if (y + h > H - M) { pdf.addPage(); y = M; } };
  const rgb = (hx) => [1, 3, 5].map((k) => parseInt(hx.slice(k, k + 2), 16));
  const escribir = (txt, size, estilo, alto, color = null, { fuente = "times", izq = false } = {}) => {
    pdf.setFont(fuente, estilo);
    pdf.setFontSize(size);
    pdf.setTextColor(...(color ? rgb(color) : [0, 0, 0]));
    String(txt).split("\n").forEach((raw) => {
      if (!raw.trim()) { y += alto * 0.6; return; }
      (izq ? [raw] : pdf.splitTextToSize(raw, ancho)).forEach((ln) => {
        hueco(alto);
        if (izq) pdf.text(ln, M, y, { baseline: "top" });
        else pdf.text(ln, cx, y, { align: "center", baseline: "top" });
        y += alto;
      });
    });
  };
  escribir(titulo, 22, "bold", 10);
  y += 4;
  l.forEach((x) => {
    if (x.t === "c") {
      y += 4; hueco(32);
      escribir(`${x.n}. ${x.titulo}${conAcordes && x.tono ? ` (${x.tono})` : ""}`, 14, "bold", 7, x.color);
      y += 1;
      if (conAcordes) {
        // Acordes alineados: fuente de ancho fijo, a la izquierda; líneas de acordes en color
        for (const ln of analizar(x.letra)) {
          if (ln.t === "vac") { y += 3; continue; }
          const color = ln.t === "ac" ? "#8a5f00" : null;
          escribir(ln.texto, 10.5, ln.t === "le" ? "normal" : "bold", 4.6, color, { fuente: "courier", izq: true });
        }
      } else escribir(x.letra, 12, "normal", 5.8);
      y += 6;
    } else if (x.t === "e") {
      y += 6; hueco(22);
      pdf.setFillColor(...rgb(x.color));
      pdf.roundedRect(M, y, ancho, 10, 2, 2, "F");
      pdf.setFont("times", "bold"); pdf.setFontSize(14); pdf.setTextColor(255, 255, 255);
      pdf.text(x.texto.toUpperCase(), cx, y + 5.2, { align: "center", baseline: "middle", maxWidth: ancho - 8 });
      y += 16;
    } else if (x.t === "r") { y += 2; escribir(`Cambio de ritmo: ${x.texto}`, 11, "bolditalic", 5.5, x.color); y += 4; }
    else { y += 2; escribir(`${etiquetas[x.t][0]}${x.texto ? ": " + x.texto : ""}`, 11, "italic", 5.5, x.color); y += 4; }
  });
  return pdf.output("blob");
}

// Cancionero: portada, índice con número de página y todas las canciones
export async function crearCancionero(lista, { titulo, subtitulo, conAcordes }) {
  const JsPDF = await cargarJsPdf();
  const pdf = new JsPDF({ unit: "mm", format: "letter" });
  const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight();
  const M = 18, ancho = W - 2 * M, POR_PAG = 38;
  // Portada
  pdf.setFillColor(29, 43, 83); pdf.rect(0, 0, W, H, "F");
  pdf.setTextColor(255, 255, 255); pdf.setFont("times", "bold"); pdf.setFontSize(30);
  pdf.text(pdf.splitTextToSize(titulo, ancho), W / 2, H * 0.38, { align: "center" });
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(16); pdf.setTextColor(243, 217, 143);
  pdf.text(subtitulo, W / 2, H * 0.38 + 22, { align: "center" });
  pdf.setFontSize(11); pdf.setTextColor(210, 215, 235);
  pdf.text(`${lista.length} canciones · ${new Date().toLocaleDateString("es", { year: "numeric", month: "long", day: "numeric" })}`, W / 2, H - 30, { align: "center" });
  // Páginas reservadas para el índice
  const pagsIndice = Math.max(1, Math.ceil(lista.length / POR_PAG));
  for (let i = 0; i < pagsIndice; i++) pdf.addPage();
  // Canciones
  const paginas = [];
  let y = M;
  const hueco = (h) => { if (y + h > H - M) { pdf.addPage(); y = M; } };
  lista.forEach((c, i) => {
    pdf.addPage(); y = M;
    paginas.push(pdf.internal.getNumberOfPages());
    pdf.setFont("times", "bold"); pdf.setFontSize(18); pdf.setTextColor(29, 43, 83);
    pdf.text(`${i + 1}. ${c.titulo}`, M, y, { baseline: "top", maxWidth: ancho }); y += 9;
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(10); pdf.setTextColor(110, 116, 140);
    const meta = [c.artista, c.seccion, conAcordes && c.tono ? `Tono: ${c.tono}` : ""].filter(Boolean).join(" · ");
    if (meta) { pdf.text(meta, M, y, { baseline: "top" }); y += 7; } else y += 2;
    pdf.setDrawColor(224, 165, 38); pdf.setLineWidth(0.6); pdf.line(M, y, M + 30, y); y += 6;
    if (conAcordes) {
      for (const ln of analizar(c.letra)) {
        if (ln.t === "vac") { y += 2.5; continue; }
        hueco(5);
        pdf.setFont("courier", ln.t === "le" ? "normal" : "bold"); pdf.setFontSize(10);
        pdf.setTextColor(...(ln.t === "ac" ? [138, 95, 0] : ln.t === "sec" ? [29, 43, 83] : [0, 0, 0]));
        pdf.text(ln.texto, M, y, { baseline: "top" }); y += 4.4;
      }
    } else {
      pdf.setFont("times", "normal"); pdf.setFontSize(12); pdf.setTextColor(0, 0, 0);
      for (const raw of String(c.letra).split("\n")) {
        if (!raw.trim()) { y += 3; continue; }
        for (const ln of pdf.splitTextToSize(raw, ancho)) { hueco(5.6); pdf.text(ln, M, y, { baseline: "top" }); y += 5.6; }
      }
    }
  });
  // Índice
  for (let p = 0; p < pagsIndice; p++) {
    pdf.setPage(2 + p);
    let yi = M;
    if (p === 0) { pdf.setFont("times", "bold"); pdf.setFontSize(20); pdf.setTextColor(29, 43, 83); pdf.text("Índice", M, yi, { baseline: "top" }); yi += 14; }
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(11);
    lista.slice(p * POR_PAG, (p + 1) * POR_PAG).forEach((c, j) => {
      const i = p * POR_PAG + j;
      pdf.setTextColor(0, 0, 0);
      const t = pdf.splitTextToSize(`${i + 1}. ${c.titulo}`, ancho - 20)[0];
      pdf.text(t, M, yi, { baseline: "top" });
      pdf.setTextColor(110, 116, 140);
      pdf.text(String(paginas[i]), W - M, yi, { baseline: "top", align: "right" });
      pdf.setDrawColor(220, 224, 236); pdf.setLineWidth(0.2); pdf.line(M + pdf.getTextWidth(t) + 2, yi + 3.6, W - M - 10, yi + 3.6);
      yi += 6.2;
    });
  }
  // Número de página al pie (menos en la portada)
  const total = pdf.internal.getNumberOfPages();
  for (let p = 2; p <= total; p++) { pdf.setPage(p); pdf.setFont("helvetica", "normal"); pdf.setFontSize(9); pdf.setTextColor(150, 150, 160); pdf.text(String(p), W / 2, H - 10, { align: "center" }); }
  return pdf.output("blob");
}
