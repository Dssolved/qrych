// A minimal .xlsx reader: an xlsx file is a zip of XML. Text and numbers of every sheet, no formatting or formulas.
import { strFromU8, unzipSync } from 'fflate';

export type XlsxSheet = { name: string; hidden: boolean; rows: string[][] };

/** A zip starts with "PK"; a CSV never does in practice. */
export const isZip = (bytes: Uint8Array) => bytes[0] === 0x50 && bytes[1] === 0x4b;

const unescape = (text: string) =>
  text
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

const attribute = (attrs: string, name: string) => attrs.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1];
/** All the text runs of a string: a rich one is split into several. */
const textOf = (xml: string) => [...xml.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => unescape(m[1])).join('');

/** "AB12" -> 27 */
function columnOf(ref: string): number {
  let n = 0;
  for (const ch of ref) {
    if (ch < 'A' || ch > 'Z') break;
    n = n * 26 + ch.charCodeAt(0) - 64;
  }
  return n - 1;
}

function readRows(xml: string, shared: string[]): string[][] {
  const rows: string[][] = [];
  for (const row of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const cells: string[] = [];
    for (const cell of (row[1] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const body = cell[2] ?? '';
      const type = attribute(cell[1], 't');
      const raw = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)?.[1] ?? '';
      const value = type === 'inlineStr' ? textOf(body) : type === 's' ? (shared[Number(raw)] ?? '') : unescape(raw);
      const ref = attribute(cell[1], 'r');
      const at = ref ? columnOf(ref) : cells.length;
      while (cells.length < at) cells.push('');
      cells[at] = value;
    }
    rows.push(cells);
  }
  return rows;
}

export function readXlsx(bytes: Uint8Array): XlsxSheet[] {
  const files = unzipSync(bytes);
  const read = (path: string) => (files[path] ? strFromU8(files[path]) : '');
  const shared = [...read('xl/sharedStrings.xml').matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]));
  const targets = new Map(
    [...read('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b([^>]*?)\/?>/g)].map((m) => [attribute(m[1], 'Id'), attribute(m[1], 'Target') ?? '']),
  );
  return [...read('xl/workbook.xml').matchAll(/<sheet\b([^>]*?)\/?>/g)].map((m) => {
    const target = targets.get(attribute(m[1], 'r:id')) ?? '';
    return {
      name: unescape(attribute(m[1], 'name') ?? ''),
      hidden: !!attribute(m[1], 'state') && attribute(m[1], 'state') !== 'visible',
      rows: readRows(read(target.startsWith('/') ? target.slice(1) : `xl/${target}`), shared),
    };
  });
}
