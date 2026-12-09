#!/usr/bin/env node
// Builds the stand-alone website version (web/index.html) from the claude.ai version (app/index.html).
// Run after every change to app/index.html:   node tools/build-web.mjs
// The app itself is not rewritten: Firebase scripts and the adapter are added in <head>,
// file links are pointed at Firebase Storage, and the claude.ai-only wording is adjusted.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
let s = fs.readFileSync(path.join(root, "app/index.html"), "utf8");
const FB = "10.14.1";
// Version stamp on our own scripts so phones and browsers always load the newest copy after an update.
const ver = f => crypto.createHash("sha1").update(fs.readFileSync(path.join(root, "web", f))).digest("hex").slice(0, 8);
function rep(from, to, label) {
  if (!s.includes(from)) { console.error("build-web: could not find " + label + " – app/index.html changed; update tools/build-web.mjs"); process.exit(1); }
  s = s.replace(from, to);
}
const head = [
  `<script>if("serviceWorker" in navigator)addEventListener("load",()=>navigator.serviceWorker.register("sw.js").catch(()=>{}));</script>`,
  `<script src="https://www.gstatic.com/firebasejs/${FB}/firebase-app-compat.js"></script>`,
  `<script src="https://www.gstatic.com/firebasejs/${FB}/firebase-auth-compat.js"></script>`,
  `<script src="https://www.gstatic.com/firebasejs/${FB}/firebase-firestore-compat.js"></script>`,
  `<script src="https://www.gstatic.com/firebasejs/${FB}/firebase-storage-compat.js"></script>`,
  `<script src="firebase-config.js?v=${ver("firebase-config.js")}"></script>`,
  `<script src="claude-adapter.js?v=${ver("claude-adapter.js")}"></script>`,
].join("\n");
// App icon, manifest and phone settings must sit inside <head>, or phones and browsers ignore them.
const pwaHead = [
  `<link rel="manifest" href="manifest.webmanifest">`,
  `<link rel="apple-touch-icon" href="icons/apple-touch-icon-v5.png">`,
  `<link rel="icon" type="image/png" sizes="192x192" href="icons/icon-192-v5.png">`,
  `<meta name="theme-color" content="#1f2d3b">`,
  `<meta name="apple-mobile-web-app-capable" content="yes">`,
  `<meta name="mobile-web-app-capable" content="yes">`,
  `<meta name="apple-mobile-web-app-status-bar-style" content="default">`,
  `<meta name="apple-mobile-web-app-title" content="OLL Warehouse">`,
].join("\n");
rep("</head>", pwaHead + "</head>", "</head>");
rep("</title>", "</title>\n" + head, "<title>");
rep(`const fileHref=id=>"/_blob/"+encodeURIComponent(id);`,
    `const fileHref=id=>(window.fileUrl?window.fileUrl(id):"/_blob/"+encodeURIComponent(id));`, "fileHref");
rep(`banner("Sign in to claude.ai to load the warehouse records.")`, `banner("Sign in to load the warehouse records.")`, "sign-in banner");
fs.writeFileSync(path.join(root, "web/index.html"), s);
console.log("web/index.html built (" + s.length.toLocaleString() + " bytes)");
