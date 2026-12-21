import fs from "fs";
import JSZip from "jszip";

function xmlEscape(s: string): string {
  return s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function colName(n: number): string {
  let x = n;
  let s = "";
  while (x >= 0) {
    s = String.fromCharCode((x % 26) + 65) + s;
    x = Math.floor(x / 26) - 1;
  }
  return s;
}

function sheetXml(rows: string[][]): string {
  const maxCols = Math.max(1, ...rows.map((r) => r.length));
  const cells: string[] = [];
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const parts: string[] = [];
    for (let c = 0; c < maxCols; c++) {
      const t = row[c] ?? "";
      const ref = `${colName(c)}${r + 1}`;
      if (!t) {
        parts.push(`<c r="${ref}"/>`);
        continue;
      }
      parts.push(`<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(t)}</t></is></c>`);
    }
    cells.push(`<row r="${r + 1}">${parts.join("")}</row>`);
  }
  const dim = `A1:${colName(maxCols - 1)}${Math.max(rows.length, 1)}`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="${dim}"/><sheetData>${cells.join("")}</sheetData></worksheet>`;
}

function safeSheetName(name: string, used: Set<string>): string {
  let base = name.replace(/[\\/?*[\]:]/g, "_").slice(0, 31) || "Sheet";
  let n = base;
  let i = 2;
  while (used.has(n.toLowerCase())) {
    const suffix = `_${i++}`;
    n = `${base.slice(0, 31 - suffix.length)}${suffix}`;
  }
  used.add(n.toLowerCase());
  return n;
}

/** 写一个可被 Excel / WPS 打开的 xlsx（无外部依赖，单元格用 inlineStr） */
export async function writeXlsx(outPath: string, sheets: { name: string; rows: string[][] }[]): Promise<void> {
  const zip = new JSZip();
  const used = new Set<string>();
  const named = sheets.map((s, i) => ({
    name: safeSheetName(s.name || `Sheet${i + 1}`, used),
    rows: s.rows.length ? s.rows : [[""]],
  }));

  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
${named.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}
</Types>`
  );
  zip.folder("_rels")!.file(
    ".rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );
  const xl = zip.folder("xl")!;
  xl.folder("_rels")!.file(
    "workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${named.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}
</Relationships>`
  );
  xl.file(
    "workbook.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>${named.map((s, i) => `<sheet name="${xmlEscape(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>
</workbook>`
  );
  const ws = xl.folder("worksheets")!;
  named.forEach((s, i) => ws.file(`sheet${i + 1}.xml`, sheetXml(s.rows)));

  const buf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  fs.writeFileSync(outPath, buf);
}
