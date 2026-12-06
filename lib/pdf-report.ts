/**
 * Renders report lines with the browser's own text engine (canvas) and places them on PDF pages as images.
 * jsPDF's built-in fonts cannot draw Bangla; the browser can, so the PDF shows Bangla correctly.
 */
export type ReportLine = { text: string; size?: number; bold?: boolean; gap?: number };

export async function saveReportPdf(title: string, lines: ReportLine[], filename: string) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, H = 297, M = 14, SCALE = 4; // px per mm on the canvas
  const newCanvas = () => { const c = document.createElement('canvas'); c.width = W * SCALE; c.height = H * SCALE; const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#111'; g.textBaseline = 'top'; return { c, g }; };
  let { c, g } = newCanvas();
  let y = M, first = true;
  const flush = () => { if (!first) doc.addPage(); first = false; doc.addImage(c.toDataURL('image/png'), 'PNG', 0, 0, W, H); };
  for (const line of [{ text: title, size: 18, bold: true, gap: 4 }, ...lines]) {
    const size = line.size ?? 11, lh = size * 0.5 + 1.5;
    if (y + lh > H - M) { flush(); ({ c, g } = newCanvas()); y = M; }
    g.font = `${line.bold ? 'bold ' : ''}${size * SCALE * 0.3528}px "Noto Sans Bengali","Hind Siliguri","Nirmala UI",Kalpurush,system-ui,sans-serif`;
    g.fillText(line.text, M * SCALE, y * SCALE, (W - 2 * M) * SCALE);
    y += lh + (line.gap ?? 0);
  }
  flush();
  doc.save(filename);
}
