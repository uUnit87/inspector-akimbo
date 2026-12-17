// Word report (.docx). Same content as the PDF, made of normal styles and tables, so it is easy to edit on a PC.
import { ORDER, SEVERITY, fit, loadPhoto, loadPicture } from './model.js';
import { EMU, REL, XML, esc, pack, rels } from './office.js';

const WIDTH = 9906; // text width in twips (1/20 pt): A4 minus 1000 on each side
const PX = WIDTH / 15; // the same in pixels
const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const DRAW = 'http://schemas.openxmlformats.org/drawingml/2006';
const NS = `xmlns:w="${W_NS}" xmlns:r="${REL}" xmlns:wp="${DRAW}/wordprocessingDrawing" xmlns:a="${DRAW}/main" xmlns:pic="${DRAW}/picture"`;

// --- XML building blocks. The order of elements inside *Pr is fixed by the format. ---
const props = ({ b, color, size } = {}) => `<w:rPr>${b ? '<w:b/>' : ''}${color ? `<w:color w:val="${color}"/>` : ''}${size ? `<w:sz w:val="${size * 2}"/>` : ''}</w:rPr>`;
const run = (text, o) => `<w:r>${props(o)}${String(text).split('\n').map((s) => `<w:t xml:space="preserve">${esc(s)}</w:t>`).join('<w:br/>')}</w:r>`;
const p = (content, { style, keep, before = 0, after = 0, align } = {}) => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${keep ? '<w:keepNext/>' : ''}<w:keepLines/><w:spacing w:before="${before}" w:after="${after}"/>${align ? `<w:jc w:val="${align}"/>` : ''}</w:pPr>${content}</w:p>`;
const tc = (w, content, { fill, valign = 'center' } = {}) => `<w:tc><w:tcPr><w:tcW w:w="${Math.round(w)}" w:type="dxa"/>${fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : ''}<w:vAlign w:val="${valign}"/></w:tcPr>${content}</w:tc>`;
const tr = (cells, { header } = {}) => `<w:tr><w:trPr><w:cantSplit/>${header ? '<w:tblHeader/>' : ''}</w:trPr>${cells.join('')}</w:tr>`;
function table(widths, rows, lines = true) {
  const line = (n) => (lines ? `<w:${n} w:val="single" w:sz="4" w:space="0" w:color="D5DCE5"/>` : `<w:${n} w:val="nil"/>`);
  const none = (n) => `<w:${n} w:val="nil"/>`;
  return `<w:tbl><w:tblPr><w:tblW w:w="${WIDTH}" w:type="dxa"/><w:tblBorders>${none('top')}${none('left')}${line('bottom')}${none('right')}${line('insideH')}${none('insideV')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${
    widths.map((w) => `<w:gridCol w:w="${Math.round(w)}"/>`).join('')}</w:tblGrid>${rows.join('')}</w:tbl>`;
}

const style = (id, name, size, pPr = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>${pPr && `<w:pPr>${pPr}</w:pPr>`}<w:rPr><w:b/><w:color w:val="${id === 'Heading2' ? '17212E' : '0B4F8A'}"/><w:sz w:val="${size}"/></w:rPr></w:style>`;
const STYLES = `${XML}<w:styles xmlns:w="${W_NS}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:color w:val="17212E"/><w:sz w:val="22"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${
  style('Title', 'Title', 46)}${style('Heading1', 'heading 1', 30, '<w:keepNext/><w:outlineLvl w:val="0"/>')}${style('Heading2', 'heading 2', 26, '<w:keepNext/><w:outlineLvl w:val="1"/>')}</w:styles>`;

export async function makeDocx(report, onProgress) {
  const parts = {};
  const links = [{ id: 'rIdStyles', type: 'styles', target: 'styles.xml' }, { id: 'rIdFooter', type: 'footer', target: 'footer1.xml' }];
  let n = 0;
  function picture(pic, maxW, maxH, ext = 'jpg') {
    n += 1;
    const [w, h] = fit(pic, maxW, maxH).map((v) => Math.round(v * EMU));
    parts[`word/media/image${n}.${ext}`] = pic.blob;
    links.push({ id: `rIdImg${n}`, type: 'image', target: `media/image${n}.${ext}` });
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${w}" cy="${h}"/><wp:docPr id="${n}" name="Picture ${n}"/><a:graphic><a:graphicData uri="${DRAW}/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${n}" name="image${n}.${ext}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdImg${n}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  }
  const body = [];
  const { profile } = report;
  const soft = { color: '5C6B7E' };

  // Header with logo
  const logo = await loadPicture(profile.logo);
  const title = (profile.company ? p(run(profile.company, soft)) : '') + p(run(report.title), { style: 'Title' });
  body.push(logo ? table([2400, WIDTH - 2400], [tr([tc(2400, p(picture(logo, 140, 70, 'png'))), tc(WIDTH - 2400, title)])], false) : title, p('', { after: 60 }));

  // Ship and inspection
  const [a, b] = [1400, WIDTH / 2 - 1400];
  const rows = [];
  for (let i = 0; i < report.info.length; i += 2) {
    rows.push(tr(report.info.slice(i, i + 2).flatMap(([label, value]) => [tc(a, p(run(label, soft))), tc(b, p(run(value, { b: true })))])));
  }
  body.push(table([a, b, a, b], rows));

  // Summary
  body.push(p(run('Summary'), { style: 'Heading1', before: 280, after: 120 }));
  const boxes = [['Total', report.findings.length, '17212E', 'FFFFFF'], ...ORDER.map((s) => [SEVERITY[s].label, report.counts[s], SEVERITY[s].color, SEVERITY[s].ink])];
  const box = WIDTH / boxes.length;
  body.push(table(boxes.map(() => box), [tr(boxes.map(([label, v, fill, color]) => tc(box,
    p(run(v, { b: true, color, size: 20 }), { align: 'center' }) + p(run(label, { color, size: 10 }), { align: 'center' }), { fill })))], false), p('', { after: 60 }));
  if (report.categories.length) {
    const num = 1000; const first = WIDTH - 5 * num;
    const row = (name, values, o, fill) => tr([tc(first, p(run(name, o)), { fill }), ...values.map((v) => tc(num, p(run(v, o), { align: 'center' }), { fill }))], { header: !!fill });
    body.push(table([first, ...Array(5).fill(num)], [
      row('Category', [...ORDER.map((s) => SEVERITY[s].label), 'Total'], { b: true, size: 10 }, 'F3F6FA'),
      ...report.categories.map((c) => row(c.name, [...ORDER.map((s) => c[s] || '–'), c.total], { size: 10 })),
    ]));
  }

  // Findings
  body.push(p(run('Findings'), { style: 'Heading1', before: 320, after: 120 }));
  if (!report.findings.length) body.push(p(run('No findings were recorded during this inspection.')));
  const half = WIDTH / 2;
  for (const [i, f] of report.findings.entries()) {
    const s = SEVERITY[f.severity];
    const photos = [];
    for (const ph of f.photos) { const pic = await loadPhoto(ph.image); if (pic) photos.push(pic); }
    body.push(table([1500, 1300, WIDTH - 2800], [tr([
      tc(1500, p(run(`No. ${f.no}`), { style: 'Heading2', keep: true }), { fill: 'F3F6FA' }),
      tc(1300, p(run(s.label, { b: true, color: s.ink }), { keep: true, align: 'center' }), { fill: s.color }),
      tc(WIDTH - 2800, p(run(`${f.category}  |  ${f.status}`, soft) + (f.note ? run(`   ${f.note}`, { b: true, color: 'A85B00' }) : ''), { keep: true }), { fill: 'F3F6FA' }),
    ])], false));
    if (f.location) body.push(p(run('Location: ', soft) + run(f.location), { keep: true, before: 80 }));
    body.push(p(run(f.text), { keep: photos.length > 0, before: 80, after: 100 }));
    if (photos.length) {
      const rowsOf = [];
      for (let k = 0; k < photos.length; k += 2) {
        rowsOf.push(tr([photos[k], photos[k + 1]].map((pic) => tc(half, p(pic ? picture(pic, PX / 2 - 14, 250) : ''), { valign: 'top' }))));
      }
      body.push(table([half, half], rowsOf, false));
    }
    body.push(p(f.videos.length ? run(`Video: ${f.videos.map((v) => v.name).join(', ')}`, { ...soft, size: 9 }) : '', { after: 200 }));
    onProgress?.((i + 1) / (report.findings.length + 1));
  }

  // Signature
  const sign = await loadPicture(profile.signature);
  const lines = [
    sign ? p(picture(sign, 220, 80, 'png'), { keep: true, before: 200 }) : p('', { keep: true, before: 900 }),
    p(run('____________________________', { color: 'D5DCE5' }), { keep: true }),
    p(run(profile.name || 'Signature', { b: true }), { keep: true }),
    profile.position && p(run(profile.position, soft), { keep: true }),
    p(run(report.made, soft)),
  ].filter(Boolean).join('');
  body.push(table([WIDTH - 4000, 4000], [tr([tc(WIDTH - 4000, p('')), tc(4000, lines)])], false), p(''));

  const small = { ...soft, size: 8.5 };
  const field = (code) => ['<w:fldChar w:fldCharType="begin"/>', `<w:instrText xml:space="preserve"> ${code} </w:instrText>`, '<w:fldChar w:fldCharType="separate"/>', '<w:t>1</w:t>', '<w:fldChar w:fldCharType="end"/>']
    .map((s) => `<w:r>${props(small)}${s}</w:r>`).join('');
  parts['word/footer1.xml'] = `${XML}<w:ftr ${NS}><w:p><w:pPr><w:tabs><w:tab w:val="right" w:pos="${WIDTH}"/></w:tabs></w:pPr>${run(`${report.ship.name}  |  ${report.name}  |  ${report.date}`, small)}<w:r><w:tab/></w:r>${run('Page ', small)}${field('PAGE')}${run(' of ', small)}${field('NUMPAGES')}</w:p></w:ftr>`;
  parts['word/document.xml'] = `${XML}<w:document ${NS}><w:body>${body.join('')}<w:sectPr><w:footerReference w:type="default" r:id="rIdFooter"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="900" w:right="1000" w:bottom="1000" w:left="1000" w:header="500" w:footer="500" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  parts['word/styles.xml'] = STYLES;
  parts['word/_rels/document.xml.rels'] = rels(links);
  parts['_rels/.rels'] = rels([{ id: 'rId1', type: 'officeDocument', target: 'word/document.xml' }], true);
  const word = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
  const out = await pack(report, parts, {
    '/word/document.xml': `${word}.document.main+xml`, '/word/styles.xml': `${word}.styles+xml`, '/word/footer1.xml': `${word}.footer+xml`,
  }, `${word}.document`);
  onProgress?.(1);
  return out;
}
