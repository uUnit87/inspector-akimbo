// Shared by Word and Excel: both are ZIP files with XML inside.
import { makeZip } from '../zip.js';

// Characters that XML does not allow would make the whole document unreadable.
export const esc = (s) => String(s ?? '').replace(/[^\t\n\r -퟿-�\u{10000}-\u{10FFFF}]/gu, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
export const EMU = 9525; // per pixel at 96 dpi
export const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG = 'http://schemas.openxmlformats.org/package/2006';

/** list: [{ id, type: 'image', target }]; root adds the link to the document properties. */
export const rels = (list, root = false) => `${XML}<Relationships xmlns="${PKG}/relationships">${
  list.map((r) => `<Relationship Id="${r.id}" Type="${REL}/${r.type}" Target="${r.target}"/>`).join('')}${
  root ? `<Relationship Id="rIdCore" Type="${PKG}/relationships/metadata/core-properties" Target="docProps/core.xml"/>` : ''}</Relationships>`;

const coreProps = (report) => `${XML}<cp:coreProperties xmlns:cp="${PKG}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${
  esc(`${report.title}: ${report.ship.name}, ${report.name}`)}</dc:title><dc:creator>${esc(report.profile.name)}</dc:creator></cp:coreProperties>`;

/** parts: { 'path/in/zip': string | Blob }; types: { '/path': content type } */
export async function pack(report, parts, types, mime) {
  const override = Object.entries({ ...types, '/docProps/core.xml': 'application/vnd.openxmlformats-package.core-properties+xml' })
    .map(([path, type]) => `<Override PartName="${path}" ContentType="${type}"/>`).join('');
  const all = {
    '[Content_Types].xml': `${XML}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="png" ContentType="image/png"/>${override}</Types>`,
    'docProps/core.xml': coreProps(report),
    ...parts,
  };
  const zip = await makeZip(Object.entries(all).map(([name, body]) => ({ name, blob: body instanceof Blob ? body : new Blob([body]) })));
  return new Blob([zip], { type: mime });
}
