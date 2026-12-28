// dibuja todas las páginas dentro de la app: funciona sin conexión y también instalada en el móvil
export async function drawPdf(data, container, width) {
  const pdfjs = await import('../vendor/pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  const doc = await pdfjs.getDocument({ data }).promise;
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      // el doble de puntos que de ancho en pantalla, para que se lea al ampliar
      const viewport = page.getViewport({ scale: width * 2 / page.getViewport({ scale: 1 }).width });
      const canvas = Object.assign(document.createElement('canvas'), { width: viewport.width, height: viewport.height });
      container.append(canvas);
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    }
  } finally {
    doc.destroy?.();
  }
}
