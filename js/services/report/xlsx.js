// Excel report (.xlsx): sheet "Summary" and sheet "Findings" with filters and small photos.
import { ORDER, SEVERITY, fit, loadPicture } from './model.js';
import { EMU, REL, XML, esc, pack, rels } from './office.js';

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const DRAW = 'http://schemas.openxmlformats.org/drawingml/2006';
const PHOTO = 110; // px

// --- Cell styles: numbers in S = position in the list inside cellXfs ---
const S = { normal: 0, title: 1, head: 2, wrap: 3, center: 4, label: 5, bold: 6, warn: 7, critical: 8, high: 9, medium: 10, low: 11 };
const font = ({ b, size = 11, color = '17212E' } = {}) => `<font>${b ? '<b/>' : ''}<sz val="${size}"/><color rgb="FF${color}"/><name val="Calibri"/><family val="2"/></font>`;
const FONTS = [font(), font({ b: 1, size: 18, color: '0B4F8A' }), font({ b: 1, color: 'FFFFFF' }), font({ color: '5C6B7E' }), font({ b: 1 }), font({ b: 1, color: 'A85B00' }), font({ b: 1, color: SEVERITY.medium.ink })];
const FILLS = ['0B4F8A', ...ORDER.map((s) => SEVERITY[s].color)].map((c) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`);
const xf = (fontId, fillId = 0, border = 0, { h, mid, wrap } = {}) => `<xf numFmtId="0" fontId="${fontId}" fillId="${fillId}" borderId="${border}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment${h ? ` horizontal="${h}"` : ''} vertical="${mid ? 'center' : 'top'}"${wrap ? ' wrapText="1"' : ''}/></xf>`;
const mid = { h: 'center' };
const XFS = [xf(0), xf(1), xf(2, 2, 1, { mid: 1, wrap: 1 }), xf(0, 0, 1, { wrap: 1 }), xf(0, 0, 1, mid), xf(3), xf(4), xf(5, 0, 1, { wrap: 1 }),
  xf(2, 3, 1, mid), xf(2, 4, 1, mid), xf(6, 5, 1, mid), xf(2, 6, 1, mid)];
const STYLES = `${XML}<styleSheet xmlns="${MAIN}"><fonts count="${FONTS.length}">${FONTS.join('')}</fonts><fills count="${FILLS.length + 2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${FILLS.join('')}</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${
  ['left', 'right', 'top', 'bottom'].map((n) => `<${n} style="thin"><color rgb="FFD5DCE5"/></${n}>`).join('')}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${XFS.length}">${XFS.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

const col = (i) => String.fromCharCode(65 + i);
// Text is always an inline string: "=1+1" or "-5" dictated by the user can never become a formula.
function cell(v, r, c, s = 0) {
  const at = `<c r="${col(c)}${r}" s="${s}"`;
  if (v === '' || v == null) return `${at}/>`;
  if (typeof v === 'number') return `${at}><v>${v}</v></c>`;
  return `${at} t="inlineStr"><is><t xml:space="preserve">${esc(String(v).slice(0, 32000))}</t></is></c>`;
}
const row = (r, cells, height) => `<row r="${r}"${height ? ` ht="${height}" customHeight="1"` : ''}>${cells.join('')}</row>`;
const cols = (list) => `<cols>${list.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`;
const print = (orientation) => `<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" fitToWidth="1" fitToHeight="0" orientation="${orientation}"/>`;

export async function makeXlsx(report, onProgress) {
  const parts = {};

  // --- Findings ---
  const heads = ['No.', 'Severity', 'Category', 'Location', 'Finding', 'Status', 'Translation', 'Photos', 'Photo', 'Video files'];
  const widths = [6, 11, 22, 26, 60, 12, 14, 9, 18, 24];
  const photoCol = heads.indexOf('Photo');
  const rows = [row(1, heads.map((v, c) => cell(v, 1, c, S.head)), 22)];
  const anchors = []; const links = [];
  for (const [i, f] of report.findings.entries()) {
    const r = i + 2;
    const textLines = f.text.split('\n').reduce((sum, s) => sum + Math.max(1, Math.ceil(s.length / 52)), 0);
    let height = textLines * 15 + 6;
    const pic = f.photos.length ? await loadPicture(f.photos[0].thumb) : null;
    if (pic) {
      height = Math.max(height, PHOTO * 0.75 + 8);
      const id = links.length + 1;
      const [w, h] = fit(pic, PHOTO, PHOTO).map(Math.round);
      parts[`xl/media/image${id}.jpg`] = pic.blob;
      links.push({ id: `rId${id}`, type: 'image', target: `../media/image${id}.jpg` });
      const at = (name, x, y) => `<xdr:${name}><xdr:col>${photoCol}</xdr:col><xdr:colOff>${x * EMU}</xdr:colOff><xdr:row>${r - 1}</xdr:row><xdr:rowOff>${y * EMU}</xdr:rowOff></xdr:${name}>`;
      // twoCell: the photo is hidden together with its row by the filter
      anchors.push(`<xdr:twoCellAnchor editAs="twoCell">${at('from', 5, 5)}${at('to', 5 + w, 5 + h)}<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${id + 1}" name="Photo ${f.no}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId${id}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${w * EMU}" cy="${h * EMU}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:twoCellAnchor>`);
    }
    const values = [f.no, SEVERITY[f.severity].label, f.category, f.location, f.text, f.status, f.note, f.photoCount, '', f.videos.map((v) => v.name).join('\n')];
    const styles = [S.center, S[f.severity], S.wrap, S.wrap, S.wrap, S.center, S.warn, S.center, S.wrap, S.wrap];
    rows.push(row(r, values.map((v, c) => cell(v, r, c, styles[c])), Math.min(409, height)));
    onProgress?.((i + 1) / (report.findings.length + 1));
  }
  const lastCol = col(heads.length - 1);
  const lastRow = report.findings.length + 1;
  parts['xl/worksheets/sheet2.xml'] = `${XML}<worksheet xmlns="${MAIN}" xmlns:r="${REL}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>${cols(widths)}<sheetData>${rows.join('')}</sheetData><autoFilter ref="A1:${lastCol}${lastRow}"/>${print('landscape')}${anchors.length ? '<drawing r:id="rId1"/>' : ''}</worksheet>`;
  if (anchors.length) {
    parts['xl/worksheets/_rels/sheet2.xml.rels'] = rels([{ id: 'rId1', type: 'drawing', target: '../drawings/drawing1.xml' }]);
    parts['xl/drawings/drawing1.xml'] = `${XML}<xdr:wsDr xmlns:xdr="${DRAW}/spreadsheetDrawing" xmlns:a="${DRAW}/main" xmlns:r="${REL}">${anchors.join('')}</xdr:wsDr>`;
    parts['xl/drawings/_rels/drawing1.xml.rels'] = rels(links);
  }

  // --- Summary ---
  const out = []; let r = 0;
  const add = (cells, height) => { r += 1; out.push(row(r, cells.map(([v, s], c) => cell(v, r, c, s)), height)); };
  add([[report.title, S.title]], 28);
  if (report.profile.company) add([[report.profile.company, S.label]]);
  add([]);
  for (const [label, value] of report.info) add([[label, S.label], [value, S.bold]]);
  add([]);
  add([['Severity', S.head], ['Findings', S.head]]);
  for (const s of ORDER) add([[SEVERITY[s].label, S[s]], [report.counts[s], S.center]]);
  add([['Total', S.wrap], [report.findings.length, S.center]]);
  add([]);
  add([['Category', S.head], ...ORDER.map((s) => [SEVERITY[s].label, S.head]), ['Total', S.head]]);
  for (const c of report.categories) add([[c.name, S.wrap], ...ORDER.map((s) => [c[s], S.center]), [c.total, S.center]]);
  parts['xl/worksheets/sheet1.xml'] = `${XML}<worksheet xmlns="${MAIN}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" tabSelected="1" workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>${cols([28, 12, 12, 12, 12, 12])}<sheetData>${out.join('')}</sheetData>${print('portrait')}</worksheet>`;

  parts['xl/workbook.xml'] = `${XML}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><bookViews><workbookView activeTab="0"/></bookViews><sheets><sheet name="Summary" sheetId="1" r:id="rId1"/><sheet name="Findings" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="1" hidden="1">Findings!$A$1:$${lastCol}$${lastRow}</definedName><definedName name="_xlnm.Print_Titles" localSheetId="1">Findings!$1:$1</definedName></definedNames></workbook>`;
  parts['xl/_rels/workbook.xml.rels'] = rels([{ id: 'rId1', type: 'worksheet', target: 'worksheets/sheet1.xml' }, { id: 'rId2', type: 'worksheet', target: 'worksheets/sheet2.xml' }, { id: 'rId3', type: 'styles', target: 'styles.xml' }]);
  parts['xl/styles.xml'] = STYLES;
  parts['_rels/.rels'] = rels([{ id: 'rId1', type: 'officeDocument', target: 'xl/workbook.xml' }], true);
  const sheet = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const file = await pack(report, parts, {
    '/xl/workbook.xml': `${sheet}.sheet.main+xml`, '/xl/worksheets/sheet1.xml': `${sheet}.worksheet+xml`, '/xl/worksheets/sheet2.xml': `${sheet}.worksheet+xml`,
    '/xl/styles.xml': `${sheet}.styles+xml`,
    ...(anchors.length && { '/xl/drawings/drawing1.xml': 'application/vnd.openxmlformats-officedocument.drawing+xml' }),
  }, `${sheet}.sheet`);
  onProgress?.(1);
  return file;
}
