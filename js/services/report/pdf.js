// PDF report, A4. Coordinates of pdf-lib start at the bottom left; here `y` goes down the page.
import { ORDER, SEVERITY, fit, loadPhoto, loadPicture } from './model.js';

const VENDOR = new URL('../../../vendor/pdf/', import.meta.url).href;
const [W, H] = [595.28, 841.89];
const M = 42;
const CW = W - 2 * M;
const BOTTOM = H - 52; // the footer lives below
const GAP = 10;

export async function makePdf(report, onProgress) {
  const { PDFDocument, rgb } = await import(`${VENDOR}pdf-lib.esm.min.js`);
  if (!self.fontkit) await import(`${VENDOR}fontkit.umd.min.js`);
  const hex = (s) => rgb(...[0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16) / 255));
  const C = { ink: hex('17212E'), soft: hex('5C6B7E'), line: hex('D5DCE5'), bg: hex('F3F6FA'), brand: hex('0B4F8A'), warn: hex('A85B00') };

  const doc = await PDFDocument.create();
  doc.registerFontkit(self.fontkit);
  const font = async (name) => doc.embedFont(await (await fetch(`${VENDOR}${name}.ttf`)).arrayBuffer(), { subset: true });
  const regular = await font('NotoSans-Regular');
  const bold = await font('NotoSans-Bold');
  const known = new Set(regular.getCharacterSet());
  const clean = (s) => [...String(s).replace(/\s*\n\s*/g, '\n').replace(/\t/g, ' ')].filter((c) => c === '\n' || known.has(c.codePointAt(0))).join('');
  doc.setTitle(`${report.title}: ${report.ship.name}, ${report.name}`);
  doc.setAuthor(report.profile.name || '');
  doc.setCreator('Inspector Akimbo');

  let page; let y;
  const newPage = () => { page = doc.addPage([W, H]); y = M; };
  const ensure = (need) => { if (y + need > BOTTOM) newPage(); };

  // --- Text ---
  const widths = new Map();
  function width(s, f, size) {
    const key = `${f === bold}${s}`;
    if (!widths.has(key)) widths.set(key, f.widthOfTextAtSize(s, 100) / 100);
    return widths.get(key) * size;
  }
  function wrap(text, f, size, max) {
    const lines = [];
    for (const para of clean(text).split('\n')) {
      let line = '';
      for (let word of para.split(' ').filter(Boolean)) {
        while (width(word, f, size) > max) { // one endless word
          let n = word.length - 1;
          while (n > 1 && width(word.slice(0, n), f, size) > max) n--;
          if (line) { lines.push(line); line = ''; }
          lines.push(word.slice(0, n));
          word = word.slice(n);
        }
        const longer = line ? `${line} ${word}` : word;
        if (width(longer, f, size) > max) { lines.push(line); line = word; } else line = longer;
      }
      lines.push(line);
    }
    return lines;
  }
  const put = (s, x, top, size, f = regular, color = C.ink) => page.drawText(s, { x, y: H - top - size, size, font: f, color });
  const rect = (x, top, w, h, color) => page.drawRectangle({ x, y: H - top - h, width: w, height: h, color });
  const rule = (top, x = M, w = CW) => page.drawLine({ start: { x, y: H - top }, end: { x: x + w, y: H - top }, thickness: 0.7, color: C.line });
  function paragraph(text, size, f = regular, color = C.ink, x = M, max = CW) {
    for (const line of wrap(text, f, size, max)) { ensure(size * 1.45); put(line, x, y, size, f, color); y += size * 1.45; }
  }
  function heading(text) {
    ensure(60);
    y += 8; put(text, M, y, 14, bold, C.brand); y += 24;
  }
  function badge(sev, x, top) {
    const s = SEVERITY[sev];
    const w = width(s.label, bold, 9) + 16;
    rect(x, top, w, 16, hex(s.color));
    put(s.label, x + 8, top + 2.5, 9, bold, hex(s.ink));
    return w;
  }
  const image = async (pic, png) => { const bytes = await pic.blob.arrayBuffer(); return png ? doc.embedPng(bytes) : doc.embedJpg(bytes); };

  // --- Header ---
  newPage();
  const logo = await loadPicture(report.profile.logo);
  let textX = M;
  if (logo) {
    const [w, h] = fit(logo, 120, 52);
    page.drawImage(await image(logo, true), { x: M, y: H - y - 26 - h / 2, width: w, height: h });
    textX = M + w + 16;
  }
  const titleTop = y;
  if (report.profile.company) paragraph(report.profile.company, 11, regular, C.soft, textX, W - M - textX);
  put(report.title, textX, y, 22, bold, C.brand);
  y = Math.max(y + 34, titleTop + 58);
  rect(M, y, CW, 2.5, C.brand);
  y += 14;

  // --- Ship and inspection, two columns ---
  for (let i = 0; i < report.info.length; i += 2) {
    const half = CW / 2;
    const cells = report.info.slice(i, i + 2).map(([label, value], k) => ({ label, x: M + k * half, lines: wrap(value, bold, 10, half - 92) }));
    const h = Math.max(...cells.map((c) => c.lines.length)) * 14 + 6;
    ensure(h);
    for (const c of cells) {
      put(c.label, c.x, y, 9.5, regular, C.soft);
      c.lines.forEach((line, n) => put(line, c.x + 82, y + n * 14 - 0.5, 10, bold));
    }
    y += h;
    rule(y - 4);
  }

  // --- Summary ---
  heading('Summary');
  const boxes = [['Total', report.findings.length, '17212E', 'FFFFFF'], ...ORDER.map((s) => [SEVERITY[s].label, report.counts[s], SEVERITY[s].color, SEVERITY[s].ink])];
  const bw = (CW - 8 * (boxes.length - 1)) / boxes.length;
  boxes.forEach(([label, n, color, ink], i) => {
    const x = M + i * (bw + 8);
    rect(x, y, bw, 50, hex(color));
    const num = String(n);
    put(num, x + (bw - width(num, bold, 20)) / 2, y + 4, 20, bold, hex(ink));
    put(label, x + (bw - width(label, regular, 10)) / 2, y + 31, 10, regular, hex(ink));
  });
  y += 64;
  if (report.categories.length) {
    const cols = [...ORDER.map((s) => SEVERITY[s].label), 'Total'];
    const first = CW - cols.length * 62;
    const row = (name, values, f, top) => {
      put(wrap(name, f, 9.5, first - 8)[0], M + 6, top + 3, 9.5, f);
      values.forEach((v, i) => { const s = String(v); put(s, M + first + i * 62 + (62 - width(s, f, 9.5)) / 2, top + 3, 9.5, f); });
    };
    rect(M, y, CW, 20, C.bg); row('Category', cols, bold, y); y += 20;
    for (const c of report.categories) {
      ensure(19);
      row(c.name, [...ORDER.map((s) => c[s] || '–'), c.total], regular, y);
      y += 19; rule(y);
    }
    y += 6;
  }

  // --- Findings ---
  heading('Findings');
  if (!report.findings.length) paragraph('No findings were recorded during this inspection.', 11);
  const x = M + 14;
  const max = CW - 14;
  const cell = (max - GAP) / 2;
  for (const [i, f] of report.findings.entries()) {
    const photos = [];
    for (const p of f.photos) { const pic = await loadPhoto(p.image); if (pic) photos.push(pic); }
    const lines = wrap(f.text, regular, 11, max);
    const meta = wrap([f.location && `Location: ${f.location}`, `Category: ${f.category}`, `Status: ${f.status}`].filter(Boolean).join('   |   '), regular, 9.5, max);
    const photoRows = [];
    for (let k = 0; k < photos.length; k += 2) {
      const pair = photos.slice(k, k + 2).map((p) => ({ p, size: fit(p, cell, 190) }));
      photoRows.push({ pair, h: Math.max(...pair.map((q) => q.size[1])) });
    }
    // Header, up to 6 lines of text and the first photos stay together.
    ensure(24 + meta.length * 14 + Math.min(lines.length, 6) * 16 + (photoRows[0] ? photoRows[0].h + GAP : 0) + 8);

    const bar = hex(SEVERITY[f.severity].color);
    let barTop = y;
    const closeBar = () => rect(M, barTop, 4, Math.max(0, y - barTop - 4), bar);
    const step = (need) => { if (y + need > BOTTOM) { closeBar(); newPage(); barTop = y; } };

    const no = `No. ${f.no}`;
    put(no, x, y, 13, bold);
    const bx = x + width(no, bold, 13) + 10;
    const used = badge(f.severity, bx, y + 1);
    if (f.note) put(f.note, bx + used + 10, y + 3, 9.5, bold, C.warn);
    y += 22;
    for (const line of meta) { put(line, x, y, 9.5, regular, C.soft); y += 14; }
    y += 2;
    for (const line of lines) { step(16); put(line, x, y, 11); y += 16; }
    for (const { pair, h } of photoRows) {
      step(h + GAP);
      y += 4;
      let px = x;
      for (const { p, size } of pair) {
        page.drawImage(await image(p), { x: px, y: H - y - size[1], width: size[0], height: size[1] });
        px += size[0] + GAP;
      }
      y += h + GAP - 4;
    }
    if (f.videos.length) { step(14); put(wrap(`Video: ${f.videos.map((v) => v.name).join(', ')}`, regular, 9, max)[0], x, y, 9, regular, C.soft); y += 14; }
    y += 4;
    closeBar();
    y += 14;
    onProgress?.((i + 1) / (report.findings.length + 1));
  }

  // --- Signature: never split between pages ---
  const sign = await loadPicture(report.profile.signature);
  ensure(130);
  y += 12;
  const sx = W - M - 210;
  if (sign) { const [w, h] = fit(sign, 180, 56); page.drawImage(await image(sign, true), { x: sx + 10, y: H - y - 58, width: w, height: h }); }
  y += 62;
  rule(y, sx, 210);
  y += 5;
  paragraph(report.profile.name || 'Signature', 10.5, bold, C.ink, sx, 210);
  if (report.profile.position) paragraph(report.profile.position, 9.5, regular, C.soft, sx, 210);
  paragraph(report.made, 9.5, regular, C.soft, sx, 210);

  // --- Footer on every page ---
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    page = p;
    rule(H - 38);
    put(wrap(`${report.ship.name}  |  ${report.name}  |  ${report.date}`, regular, 8.5, CW - 90)[0], M, H - 32, 8.5, regular, C.soft);
    const s = `Page ${i + 1} of ${pages.length}`;
    put(s, W - M - width(s, regular, 8.5), H - 32, 8.5, regular, C.soft);
  });
  const bytes = await doc.save();
  onProgress?.(1);
  return new Blob([bytes], { type: 'application/pdf' });
}
