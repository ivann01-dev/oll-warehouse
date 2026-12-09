#!/usr/bin/env node
// Loads a "Warehouse backup YYYY-MM-DD.xlsx" (made with the ⤓ Download backup button on the Overview page)
// into a Firebase project: every record into Firestore (same collection names and record ids)
// and every attached photo / PDF into Cloud Storage at files/<fileId>, so fileId links keep working.
//
// Usage:
//   node import-backup.mjs "Warehouse backup 2026-12-09.xlsx" --dry-run
//   node import-backup.mjs "Warehouse backup 2026-12-09.xlsx" --key service-account.json --bucket <project-id>.appspot.com
//
// --dry-run   read the backup and print what would be imported; nothing is written.
// --key       Firebase service-account JSON (Project settings → Service accounts → Generate new private key).
//             Keep it secret and never commit it (it is in .gitignore).
// --bucket    Cloud Storage bucket name (only if Cloud Storage is used). Without it, photos/PDFs are
//             stored inside the database in pieces – no billing plan needed.
// --no-files  import records only, skip photos/PDFs.

import fs from "node:fs";
import XLSX from "xlsx";

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith("--") && !isValueOf(a));
const flag = n => args.includes(n);
const opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
function isValueOf(a) { const i = args.indexOf(a); return i > 0 && ["--key", "--bucket"].includes(args[i - 1]); }

if (!file || !fs.existsSync(file)) { console.error("Give the backup .xlsx file as the first argument."); process.exit(1); }

export function readBackup(path) {
  const wb = XLSX.read(fs.readFileSync(path), { type: "buffer" });
  const js = wb.Sheets["_json"];
  if (!js) throw new Error("This file has no _json sheet – is it a backup made with the Download backup button?");
  const rows = XLSX.utils.sheet_to_json(js, { header: 1, raw: true }).slice(1);
  const parts = {};
  for (const [col, part, chunk] of rows) {
    if (!col) continue;
    (parts[col] ||= []).push([Number(part), String(chunk ?? "")]);
  }
  const collections = {};
  for (const [col, list] of Object.entries(parts)) {
    list.sort((a, b) => a[0] - b[0]);
    collections[col] = JSON.parse(list.map(p => p[1]).join(""));
  }
  const files = {};
  const fs_ = wb.Sheets["_files"];
  if (fs_) {
    const frows = XLSX.utils.sheet_to_json(fs_, { header: 1, raw: true }).slice(1);
    const tmp = {};
    for (const [id, part, type, data] of frows) {
      if (!id) continue;
      (tmp[id] ||= { type: type || "application/octet-stream", parts: [] }).parts.push([Number(part), String(data ?? "")]);
    }
    for (const [id, f] of Object.entries(tmp)) {
      f.parts.sort((a, b) => a[0] - b[0]);
      files[id] = { type: f.type, data: Buffer.from(f.parts.map(p => p[1]).join(""), "base64") };
    }
  }
  return { collections, files };
}

const { collections, files } = readBackup(file);
console.log("Backup:", file);
let total = 0;
for (const [c, docs] of Object.entries(collections)) { console.log(`  ${c.padEnd(14)} ${String(docs.length).padStart(5)} records`); total += docs.length; }
const fileBytes = Object.values(files).reduce((s, f) => s + f.data.length, 0);
console.log(`  ${"TOTAL".padEnd(14)} ${String(total).padStart(5)} records, ${Object.keys(files).length} files (${(fileBytes / 1048576).toFixed(1)} MB)`);

if (flag("--dry-run")) { console.log("Dry run: nothing written."); process.exit(0); }

const key = opt("--key"), bucket = opt("--bucket");
if (!key) { console.error("Missing --key service-account.json"); process.exit(1); }
const { initializeApp, cert } = await import("firebase-admin/app");
const { getFirestore } = await import("firebase-admin/firestore");
initializeApp({ credential: cert(JSON.parse(fs.readFileSync(key, "utf8"))), ...(bucket ? { storageBucket: bucket } : {}) });
const db = getFirestore();

for (const [c, docs] of Object.entries(collections)) {
  for (let i = 0; i < docs.length; i += 400) {
    const batch = db.batch();
    for (const d of docs.slice(i, i + 400)) {
      const { _id, ...data } = d;
      if (!_id) continue;
      batch.set(db.collection(c).doc(String(_id)), data);
    }
    await batch.commit();
  }
  console.log(`Imported ${c}: ${docs.length}`);
}

if (!flag("--no-files") && Object.keys(files).length && !bucket) {
  // No Cloud Storage: keep each file inside the database, split into pieces (same format the website uses).
  const PIECE = 700000; let n = 0;
  for (const [id, f] of Object.entries(files)) {
    const b64 = f.data.toString("base64"), parts = Math.ceil(b64.length / PIECE) || 1;
    for (let i = 0; i < parts; i++) await db.doc(`fileParts/${id}_${i}`).set({ d: b64.slice(i * PIECE, (i + 1) * PIECE) });
    await db.doc(`files/${id}`).set({ parts, type: f.type, size: f.data.length, at: Date.now(), imported: true });
    if (++n % 20 === 0) console.log(`  stored ${n} files…`);
  }
  console.log(`Stored ${n} files in the database (files + fileParts).`);
  console.log("Done."); process.exit(0);
}
if (!flag("--no-files") && Object.keys(files).length) {
  const { getStorage } = await import("firebase-admin/storage");
  const b = getStorage().bucket();
  let n = 0;
  for (const [id, f] of Object.entries(files)) {
    await b.file(`files/${id}`).save(f.data, { contentType: f.type, resumable: false });
    if (++n % 20 === 0) console.log(`  uploaded ${n} files…`);
  }
  console.log(`Uploaded ${n} files to gs://${bucket}/files/`);
}
console.log("Done.");
