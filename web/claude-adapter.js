/* Warehouse Stock Control – Firebase adapter.
 *
 * The app was written for the claude.ai runtime and asks for services with
 * window.claude.use(name). This file provides the same services backed by the
 * company's own Firebase project, plus the login screen, Log out and a Users
 * manager for admins. Load order (see index.html <head>):
 *   firebase-*-compat.js  →  firebase-config.js  →  claude-adapter.js  →  app
 *
 * Roles live in Firestore users/{uid}: { name, email, role, active }.
 *   admin       – everything + manage users
 *   storekeeper – receive, withdraw, stocktake, jobs, purchase list
 *   withdrawer  – withdraw only (withdrawal sheets, QR / single withdrawals with both photos); everything else view only
 *   viewer      – read only
 * Security is enforced by firebase/firestore.rules and storage.rules.
 */
(function () {
  "use strict";
  const cfg = window.FIREBASE_CONFIG;
  if (!cfg || !window.firebase) { console.error("Firebase config or SDK missing"); return; }

  const app = firebase.initializeApp(cfg);
  const auth = firebase.auth();
  const fs = firebase.firestore();
  /* ---------- offline mode ----------
     Keep a copy of the data on this device (IndexedDB) so the app opens and works without internet.
     Changes made offline are saved on the device and sent automatically when the connection is back. */
  try { fs.enablePersistence({ synchronizeTabs: true }).catch(e => console.warn("Offline copy not available:", e && e.code)); } catch (e) { /* older browser */ }
  let pendingWrites = 0;
  // OFFLINE MODE switch: work from this device only (weak signal), send everything with Sync
  let offMode = false; try { offMode = localStorage.getItem("fbOffMode") === "1"; } catch (e) {}
  if (offMode) { try { fs.disableNetwork(); } catch (e) {} }
  const isOff = () => offMode || !navigator.onLine;
  const offlineBadge = () => {
    let el = document.getElementById("fbOffline");
    if (!el && document.body) { el = document.createElement("div"); el.id = "fbOffline"; el.setAttribute("role", "status"); document.body.appendChild(el); }
    if (!el) return;
    const off = isOff();
    el.hidden = !off && pendingWrites === 0;
    el.className = off ? "off" : "sync";
    el.innerHTML = "";
    const t = document.createElement("span");
    t.textContent = off
      ? (offMode ? "OFFLINE MODE" : "Offline") + (pendingWrites ? " · " + pendingWrites + " change" + (pendingWrites === 1 ? "" : "s") + " saved on this device" : " · changes are saved on this device")
      : pendingWrites + " saved change" + (pendingWrites === 1 ? "" : "s") + " waiting to be sent";
    el.appendChild(t);
    if (pendingWrites || offMode) { const b = document.createElement("button"); b.type = "button"; b.textContent = "⟳ Sync now"; b.onclick = syncNow; el.appendChild(b); }
    const sb = document.getElementById("fbSyncInfo"); if (sb) sb.textContent = syncInfo();
    drawOffTab(); footText();
  };
  addEventListener("online", offlineBadge); addEventListener("offline", offlineBadge);
  // menu footer: say it plainly when working from the device
  let footObs = null;
  function footText() {
    const rf = document.getElementById("railFoot"); if (!rf) return;
    if (!footObs) { footObs = new MutationObserver(() => { if (isOff()) setFoot(rf); }); footObs.observe(rf, { childList: true, characterData: true, subtree: true }); }
    if (isOff()) setFoot(rf); else if (/Offline|working from this device/.test(rf.textContent)) rf.textContent = "Live · changes sync for everyone";
  }
  function setFoot(rf) {
    let t = null; try { t = Number(localStorage.getItem("fbLastSync")) || null; } catch (e) {}
    const txt = (offMode ? "Offline mode" : "Offline") + " · working from this device" + (t ? " · last sync " + new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "");
    if (rf.textContent !== txt) rf.textContent = txt;
  }
  function drawOffTab() {
    const nav = document.getElementById("nav"); if (!nav || !me) return;
    let el = document.getElementById("fbOffTab");
    if (!el) {
      el = document.createElement("div"); el.className = "nav-grp"; el.id = "fbOffTab";
      el.innerHTML = '<button type="button" class="nav-g" role="switch"><span>Offline mode</span><span class="fb-sw" aria-hidden="true"><i></i></span></button>' +
        '<div class="fb-offhint"></div>';
      nav.appendChild(el);
      el.querySelector("button").onclick = () => setOffMode(!offMode);
    }
    el.classList.toggle("on", offMode);
    el.querySelector("button").setAttribute("aria-checked", String(offMode));
    el.querySelector(".fb-offhint").textContent = offMode
      ? "ON – working from this device. " + (pendingWrites ? pendingWrites + " change" + (pendingWrites === 1 ? "" : "s") + " to send. " : "") + "Press Sync when you have signal."
      : (!navigator.onLine ? "No internet – working from this device." : "");
  }
  async function setOffMode(on) {
    offMode = on; try { localStorage.setItem("fbOffMode", on ? "1" : "0"); } catch (e) {}
    try { if (on) await fs.disableNetwork(); else await fs.enableNetwork(); } catch (e) {}
    offlineBadge();
    if (!on && navigator.onLine) syncNow();
  }
  /* one-click Sync: send everything saved on this device and wait until the server has it all */
  let syncing = false;
  function syncInfo() {
    if (syncing) return "Syncing…";
    if (offMode) return "Offline mode – changes are kept on this device" + (pendingWrites ? " (" + pendingWrites + " waiting)" : "");
    if (!navigator.onLine) return "Offline – changes are kept on this device";
    if (pendingWrites) return pendingWrites + " change" + (pendingWrites === 1 ? "" : "s") + " waiting";
    let t = null; try { t = Number(localStorage.getItem("fbLastSync")) || null; } catch (e) {}
    return t ? "All synced · " + new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "Online";
  }
  async function syncNow() {
    const say = (m, bad) => { const el = document.getElementById("fbSyncInfo"); if (el) { el.textContent = m; el.classList.toggle("bad", !!bad); } const b = document.getElementById("fbOffline"); if (b && !b.hidden) { const sp = b.querySelector("span"); if (sp) sp.textContent = m; } };
    if (!navigator.onLine) { say("No internet yet – your changes are safe on this device. Press Sync again when you're connected.", true); return; }
    if (syncing) return; syncing = true; say("Syncing…");
    try {
      await fs.enableNetwork();
      await Promise.race([fs.waitForPendingWrites(), new Promise((_, r) => setTimeout(() => r(new Error("timeout")), 60000))]);
      if (offMode) { await new Promise(r => setTimeout(r, 2500)); await fs.disableNetwork(); }   // pick up the team's latest records, then back to offline
      try { localStorage.setItem("fbLastSync", String(Date.now())); } catch (e) {}
      syncing = false; pendingWrites = 0; offlineBadge();
      const tm = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      say("All changes sent ✓ " + tm + (offMode ? " · still in Offline mode" : ""));
    } catch (e) {
      syncing = false; if (offMode) { try { await fs.disableNetwork(); } catch (x) {} } offlineBadge();
      say(e && e.message === "timeout" ? "The connection is slow – still sending. Your changes are safe; try Sync again in a minute." : "Couldn't sync: " + friendly(e), true);
    }
  }
  /* Firestore only finishes a save when the server confirms it, so without internet every "await save"
     in the app would wait forever. The change is already stored on the device at that point, so let the
     app carry on: offline the save counts as done at once; online it waits up to 10 s for the server. */
  function track(p) {
    pendingWrites++; offlineBadge();
    let done = false;
    const settled = p.then(v => { done = true; return v; });
    p.catch(e => { console.warn("Save failed", e); if (!done) return; const t = document.getElementById("toast"); if (t) { t.textContent = "A change could not be saved: " + friendly(e); t.hidden = false; setTimeout(() => { t.hidden = true; }, 7000); } })
     .finally(() => { pendingWrites = Math.max(0, pendingWrites - 1); offlineBadge(); });
    const wait = ms => new Promise(r => setTimeout(r, ms));
    return Promise.race([settled, wait(isOff() ? 60 : 10000).then(() => { done = true; })]);
  }
  // stock changes are sent as "add / take away N", so withdrawals made on two phones while offline both count
  try { if (firebase.firestore.FieldValue) fs.increment = n => firebase.firestore.FieldValue.increment(n); } catch (e) {}
  try {
    const NS = firebase.firestore;
    for (const [C, names] of [[NS.DocumentReference, ["set", "update", "delete"]], [NS.WriteBatch, ["commit"]]]) {
      if (!C || !C.prototype) continue;
      for (const n of names) { const o = C.prototype[n]; if (typeof o !== "function" || o.__offline) continue;
        const f = function (...a) { return track(o.apply(this, a)); }; f.__offline = true; C.prototype[n] = f; }
    }
    const CR = NS.CollectionReference;
    if (CR && CR.prototype && !CR.prototype.add.__offline) {
      const f = function (data) { const ref = this.doc(); return ref.set(data).then(() => ref); }; f.__offline = true; CR.prototype.add = f;
    }
  } catch (e) { console.warn("Offline saving not set up", e); }
  // Where photos / documents are kept: "firestore" (default – no billing needed; files are split into
  // pieces inside the database) or "storage" (Cloud Storage – needs the Blaze plan).
  const FILES = window.FIREBASE_FILES === "storage" ? "storage" : "firestore";
  let storage = null;
  if (FILES === "storage") { try { storage = firebase.storage(); } catch (e) { /* Storage not enabled */ } }
  const PIECE = 700000;                    // characters of base64 per database piece (< 1 MB limit)
  const MAX_FILE = 15 * 1024 * 1024;       // largest file kept in the database

  /* ---------- session state ---------- */
  const ROLE_TXT = { admin: "Admin", storekeeper: "Storekeeper", withdrawer: "Withdraw only", viewer: "Viewer" };
  let me = null;            // { uid, name, email, role }
  let readyResolve;
  const ready = new Promise(r => (readyResolve = r));
  const fileUrls = {};      // fileId -> download URL (from files/{id})
  const profiles = {};      // uid -> name

  /* Files kept in the database are loaded when a page shows them: fileUrl() first returns a
     placeholder (#wsc-file-<id>) and the observer below swaps in the real picture/link once loaded. */
  const blobUrls = {}, loading = {};
  async function loadBlob(id) {
    const f = await fs.doc("files/" + id).get();
    if (!f.exists) throw new Error("file not found");
    const v = f.data();
    if (v.url) { const r = await fetch(v.url); return r.blob(); }
    const parts = [];
    for (let i = 0; i < (v.parts || 0); i++) { const p = await fs.doc("fileParts/" + id + "_" + i).get(); parts.push(p.exists ? p.data().d : ""); }
    const bin = atob(parts.join("")), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return new Blob([u8], { type: v.type || "application/octet-stream" });
  }
  function ensure(id) {
    if (blobUrls[id] || loading[id]) return loading[id];
    loading[id] = loadBlob(id).then(b => { blobUrls[id] = URL.createObjectURL(b); swap(); return b; })
      .catch(e => { console.warn("file", id, e); delete loading[id]; });
    return loading[id];
  }
  const PH = "#wsc-file-";
  function swap(root) {
    (root || document).querySelectorAll(`[src^="${PH}"],[href^="${PH}"]`).forEach(el => {
      const attr = el.hasAttribute("src") && el.getAttribute("src").startsWith(PH) ? "src" : "href";
      const id = decodeURIComponent(el.getAttribute(attr).slice(PH.length));
      if (blobUrls[id]) el.setAttribute(attr, blobUrls[id]); else ensure(id);
    });
  }
  new MutationObserver(() => swap()).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["src", "href"] });
  window.fileUrl = id => fileUrls[id] || blobUrls[id] || (PH + encodeURIComponent(id));

  /* ---------- styles for login + account box ---------- */
  const css = `
  #fbLogin,#fbSplash{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;
    background:#eef2f5;font-family:Inter,system-ui,-apple-system,sans-serif;padding:16px;
    padding-top:max(16px,env(safe-area-inset-top,0px));padding-bottom:max(16px,env(safe-area-inset-bottom,0px));overflow:auto}
  #fbSplash{z-index:10000;flex-direction:column;gap:22px;transition:opacity .35s}
  #fbSplash.out{opacity:0;pointer-events:none}
  #fbSplash img{width:min(260px,64vw);height:auto;mix-blend-mode:multiply}
  #fbSplash .t{font-size:19px;font-weight:700;color:#14213d;letter-spacing:-.01em}
  #fbSplash .spin{width:26px;height:26px;border-radius:50%;border:3px solid #d5dee7;border-top-color:#024c7a;animation:fbspin .8s linear infinite}
  @keyframes fbspin{to{transform:rotate(360deg)}}
  #fbLogin[hidden],#fbSplash[hidden]{display:none}
  #fbLogin .card{background:#fff;color:#14213d;border-radius:22px;border:1px solid #dfe5ec;box-shadow:0 18px 40px rgba(20,40,60,.10);
    width:100%;max-width:420px;padding:34px 30px 30px;display:flex;flex-direction:column;gap:16px}
  #fbLogin .logo{display:block;width:min(260px,72%);height:auto;margin:0 auto 6px}
  #fbLogin h1{margin:0;font-size:clamp(21px,6vw,26px);white-space:nowrap;font-weight:700;letter-spacing:-.02em;text-align:center;color:#111827}
  #fbLogin p{margin:-6px 0 6px;color:#64748b;font-size:15.5px;text-align:center}
  #fbLogin label{display:flex;flex-direction:column;gap:8px;font-size:15px;font-weight:600;color:#2b3a4a}
  #fbLogin input{font:inherit;font-weight:400;font-size:16px;padding:13px 14px;border:1.5px solid #d5dce6;border-radius:12px;background:#fff;color:#111827}
  #fbLogin input:focus{outline:none;border-color:#024c7a;box-shadow:0 0 0 3px #dbe8f1}
  #fbLogin button{font:inherit;font-weight:600;font-size:16px;padding:14px;border-radius:12px;border:0;cursor:pointer}
  #fbLogin .go{background:#0b5d84;color:#fff;margin-top:4px}
  #fbLogin .go:disabled{opacity:.7}
  #fbLogin .link{background:none;color:#64748b;padding:4px;font-weight:500;font-size:14px}
  #fbLogin .link#fbSetup{color:#e34a02}
  #fbLogin .msg{font-size:14px;min-height:0;color:#c0362c;text-align:center}
  #fbLogin .msg:empty{display:none}
  #fbLogin .msg.ok{color:#16794a}
  #fbOffline{position:fixed;left:50%;transform:translateX(-50%);top:max(10px,env(safe-area-inset-top,0px));z-index:9998;
    padding:8px 14px;border-radius:999px;font:600 13px/1.3 Inter,system-ui,sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.18);max-width:calc(100vw - 24px);text-align:center}
  #fbOffline.off{background:#3b2a05;color:#ffd77a}
  #fbOffline.sync{background:#0b5d84;color:#fff}
  #fbOffline[hidden]{display:none}
  #fbOffTab .nav-g{margin-top:6px}
  #fbOffTab .fb-sw{width:34px;height:18px;border-radius:999px;background:rgba(255,255,255,.25);position:relative;flex:none;transition:background .2s}
  #fbOffTab .fb-sw i{position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:#fff;transition:left .2s}
  #fbOffTab.on .nav-g{background:#b7791f!important;color:#fff!important}
  #fbOffTab.on .fb-sw{background:#3b2a05}
  #fbOffTab.on .fb-sw i{left:18px}
  #fbOffTab .fb-offhint{font-size:12px;line-height:1.35;color:var(--rail-ink,#e6edf5);opacity:.85;padding:4px 6px 0}
  #fbOffTab .fb-offhint:empty{display:none}
  #fbOffline{display:flex;align-items:center;gap:10px}
  #fbOffline button{font:inherit;font-size:12.5px;padding:4px 10px;border-radius:999px;border:0;cursor:pointer;background:#fff;color:#0b3d5c}
  #fbAcct .sync-info{flex-basis:100%;font-size:12px;opacity:.8}
  #fbAcct .sync-info.bad{color:#ffd77a;opacity:1}
  #fbAcct{display:flex;align-items:center;gap:8px;padding:10px 20px 14px;color:var(--rail-ink,#e6edf5);font-size:13px;flex-wrap:wrap}
  #fbAcct b{font-weight:600}
  #fbAcct .role{opacity:.7;font-size:12px}
  #fbAcct button{font:inherit;font-size:12.5px;padding:5px 10px;border-radius:7px;border:1px solid rgba(255,255,255,.25);
    background:transparent;color:inherit;cursor:pointer}
  #fbAcct button:hover{background:rgba(255,255,255,.1)}
  #fbUsers{border:0;border-radius:14px;padding:0;max-width:640px;width:calc(100% - 24px)}
  #fbUsers .h{padding:16px 20px;border-bottom:1px solid #e3e8ef;display:flex;justify-content:space-between;align-items:center}
  #fbUsers .b{padding:16px 20px;display:flex;flex-direction:column;gap:12px;max-height:70vh;overflow:auto}
  #fbUsers table{width:100%;border-collapse:collapse;font-size:13.5px}
  #fbUsers td,#fbUsers th{padding:8px;border-bottom:1px solid #e3e8ef;text-align:left}
  #fbUsers .row{display:flex;gap:8px;flex-wrap:wrap}
  #fbUsers input,#fbUsers select{font:inherit;padding:8px 10px;border:1px solid #d5dce6;border-radius:8px}
  #fbUsers button{font:inherit;padding:8px 12px;border-radius:8px;border:1px solid #d5dce6;background:#fff;cursor:pointer}
  #fbUsers button.go{background:#1d6fd8;color:#fff;border-color:#1d6fd8;font-weight:600}
  `;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  /* ---------- opening screen (shown until sign-in is checked) ---------- */
  const splashAt = Date.now();
  function showSplash() {
    if (document.getElementById("fbSplash")) return;
    const el = document.createElement("div"); el.id = "fbSplash";
    el.innerHTML = '<img src="icons/oll-logo.jpg" alt="Ocean Logistics Limited"><div class="t">Warehouse Stock Control</div><div class="spin" aria-label="Loading"></div>';
    (document.body || document.documentElement).appendChild(el);
  }
  function hideSplash() {
    const el = document.getElementById("fbSplash"); if (!el || el.classList.contains("out")) return;
    setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 400); }, Math.max(0, 900 - (Date.now() - splashAt)));
  }
  if (document.body) showSplash(); else document.addEventListener("DOMContentLoaded", showSplash);
  setTimeout(hideSplash, 12000); // never block the app if sign-in checking stalls

  /* ---------- login screen ---------- */
  function loginHtml() {
    return `<form class="card" id="fbForm" autocomplete="on">
      <img class="logo" src="icons/oll-logo.jpg" alt="Ocean Logistics Limited">
      <h1 id="fbTitle">Warehouse Stock Control</h1>
      <p id="fbSub">Sign in with your email and password.</p>
      <label id="fbNameWrap" hidden>Your name<input id="fbName" autocomplete="name"></label>
      <label>Email<input id="fbEmail" type="email" autocomplete="username" required></label>
      <label id="fbPassWrap">Password<input id="fbPass" type="password" autocomplete="current-password" required minlength="6"></label>
      <div class="msg" id="fbMsg" role="status"></div>
      <button class="go" id="fbGo" type="submit">Sign in</button>
      <button class="link" id="fbForgot" type="button">Forgot password?</button>
      <button class="link" id="fbSetup" type="button" hidden>First time setup: create the admin account</button>
    </form>`;
  }
  let mode = "signin"; // signin | reset | setup
  function setMode(m) {
    mode = m;
    const q = s => document.getElementById(s);
    q("fbMsg").textContent = ""; q("fbMsg").className = "msg";
    q("fbNameWrap").hidden = m !== "setup";
    q("fbPassWrap").hidden = m === "reset";
    q("fbPass").required = m !== "reset";
    q("fbPass").autocomplete = m === "setup" ? "new-password" : "current-password";
    q("fbSub").textContent = m === "reset" ? "We'll email you a link to set a new password"
      : m === "setup" ? "Create the first admin account for this warehouse" : "Sign in with your email and password.";
    q("fbGo").textContent = m === "reset" ? "Send reset email" : m === "setup" ? "Create admin account" : "Sign in";
    q("fbForgot").textContent = m === "signin" ? "Forgot password?" : "Back to sign in";
  }
  function showLogin(msg, ok) {
    let el = document.getElementById("fbLogin");
    if (!el) {
      el = document.createElement("div"); el.id = "fbLogin"; el.innerHTML = loginHtml();
      document.body.appendChild(el);
      const q = s => document.getElementById(s);
      q("fbForgot").onclick = () => setMode(mode === "signin" ? "reset" : "signin");
      q("fbSetup").onclick = () => setMode("setup");
      q("fbForm").onsubmit = async e => {
        e.preventDefault();
        const email = q("fbEmail").value.trim(), pass = q("fbPass").value, m = q("fbMsg");
        m.className = "msg"; m.textContent = "Please wait…"; q("fbGo").disabled = true;
        try {
          if (mode === "reset") {
            await auth.sendPasswordResetEmail(email);
            m.className = "msg ok"; m.textContent = "Check your email for the reset link.";
          } else if (mode === "setup") {
            const name = q("fbName").value.trim() || email;
            const cred = await auth.createUserWithEmailAndPassword(email, pass);
            const b = fs.batch();
            b.set(fs.doc("users/" + cred.user.uid), { name, email, role: "admin", active: true, createdAt: Date.now() });
            b.set(fs.doc("settings/adminCreated"), { uid: cred.user.uid, at: Date.now() });
            await b.commit();
          } else {
            await auth.signInWithEmailAndPassword(email, pass);
          }
        } catch (err) {
          m.className = "msg";
          m.textContent = friendly(err);
        } finally { q("fbGo").disabled = false; }
      };
      // Offer first-time setup only while no admin exists yet.
      fs.doc("settings/adminCreated").get().then(d => { q("fbSetup").hidden = d.exists; }, () => { q("fbSetup").hidden = false; });
    }
    el.hidden = false; hideSplash();
    const m = document.getElementById("fbMsg");
    if (msg) { m.textContent = msg; m.className = ok ? "msg ok" : "msg"; }
  }
  function hideLogin() { const el = document.getElementById("fbLogin"); if (el) el.hidden = true; }
  function friendly(err) {
    const c = (err && err.code) || "";
    if (/wrong-password|invalid-credential|user-not-found|invalid-login/.test(c)) return "Email or password is not correct.";
    if (/too-many-requests/.test(c)) return "Too many tries. Wait a few minutes or reset your password.";
    if (/email-already-in-use/.test(c)) return "That email already has an account. Sign in instead.";
    if (/weak-password/.test(c)) return "Use a password of at least 6 characters.";
    if (/invalid-email/.test(c)) return "That email address doesn't look right.";
    if (/network/.test(c)) return "No internet connection.";
    if (/permission-denied/.test(c)) return "This account isn't allowed to do that.";
    return (err && err.message) || "Something went wrong.";
  }

  /* ---------- account box in the side menu ---------- */
  function drawAccount() {
    const foot = document.getElementById("railFoot");
    if (!foot) return;
    let box = document.getElementById("fbAcct");
    if (!box) { box = document.createElement("div"); box.id = "fbAcct"; foot.parentNode.insertBefore(box, foot.nextSibling); }
    const roleTxt = ROLE_TXT[me.role] || me.role;
    box.innerHTML = `<span>Signed in as <b></b> <span class="role"></span></span>
      ${me.role === "admin" ? '<button type="button" id="fbUsersBtn">Users</button><button type="button" id="fbImpBtn">Import backup</button>' : ""}
      <button type="button" id="fbSyncBtn" title="Send everything saved on this device and get the latest records">⟳ Sync</button>
      <button type="button" id="fbOut">Log out</button><span id="fbSyncInfo" class="sync-info"></span>`;
    box.querySelector("b").textContent = me.name || me.email;
    box.querySelector(".role").textContent = "· " + roleTxt;
    box.querySelector("#fbOut").onclick = async () => {
      if (pendingWrites || !navigator.onLine) {
        if (!navigator.onLine) { alert("You're offline. Logging out now needs internet to sign back in, and changes not yet sent could be lost. Connect, press Sync, then log out."); return; }
        if (!confirm("Some changes haven't been sent yet. Send them first?")) return;
        await syncNow(); if (pendingWrites) return;
      }
      auth.signOut().then(() => location.reload());
    };
    box.querySelector("#fbSyncBtn").onclick = syncNow;
    box.querySelector("#fbSyncInfo").textContent = syncInfo();
    const ub = box.querySelector("#fbUsersBtn"); if (ub) ub.onclick = openUsers;
    const ib = box.querySelector("#fbImpBtn"); if (ib) ib.onclick = openImport;
  }

  /* ---------- Users manager (admins) ---------- */
  let second = null; // secondary app so creating a user doesn't sign the admin out
  async function openUsers() {
    let d = document.getElementById("fbUsers");
    if (!d) {
      d = document.createElement("dialog"); d.id = "fbUsers";
      d.innerHTML = `<div class="h"><b>Users</b><button type="button" id="fbUClose">Close</button></div>
        <div class="b">
          <table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Active</th></tr></thead><tbody id="fbUList"></tbody></table>
          <b>Add a person</b>
          <div class="row"><input id="fbUName" placeholder="Name"><input id="fbUEmail" type="email" placeholder="Email">
            <input id="fbUPass" type="text" placeholder="Temporary password (6+)">
            <select id="fbURole"><option value="storekeeper">Storekeeper</option><option value="withdrawer">Withdraw only</option><option value="viewer">Viewer</option><option value="admin">Admin</option></select>
            <button class="go" type="button" id="fbUAdd">Add</button></div>
          <div id="fbUMsg" style="font-size:13px"></div>
          <div style="font-size:12.5px;color:#64748b">Give the person their email and temporary password. They can change it with "Forgot password?" on the sign-in screen.</div>
        </div>`;
      document.body.appendChild(d);
      d.querySelector("#fbUClose").onclick = () => d.close();
      d.querySelector("#fbUAdd").onclick = addUser;
    }
    await listUsers();
    d.showModal();
  }
  async function listUsers() {
    const s = await fs.collection("users").get();
    const tb = document.getElementById("fbUList"); tb.innerHTML = "";
    s.docs.forEach(doc => {
      const u = doc.data(), tr = document.createElement("tr");
      tr.innerHTML = `<td></td><td></td><td><select><option value="admin">Admin</option><option value="storekeeper">Storekeeper</option><option value="withdrawer">Withdraw only</option><option value="viewer">Viewer</option></select></td><td><input type="checkbox"></td>`;
      tr.children[0].textContent = u.name || ""; tr.children[1].textContent = u.email || "";
      const sel = tr.querySelector("select"), chk = tr.querySelector("input");
      sel.value = u.role || "viewer"; chk.checked = u.active !== false;
      const self = doc.id === me.uid; sel.disabled = chk.disabled = self;
      sel.onchange = () => fs.doc("users/" + doc.id).update({ role: sel.value });
      chk.onchange = () => fs.doc("users/" + doc.id).update({ active: chk.checked });
      tb.appendChild(tr);
    });
  }
  async function addUser() {
    const q = s => document.getElementById(s), m = q("fbUMsg");
    const name = q("fbUName").value.trim(), email = q("fbUEmail").value.trim(), pass = q("fbUPass").value, role = q("fbURole").value;
    if (!name || !email || pass.length < 6) { m.style.color = "#c0362c"; m.textContent = "Enter a name, email and a temporary password of 6+ characters."; return; }
    m.style.color = ""; m.textContent = "Adding…";
    try {
      second = second || firebase.initializeApp(cfg, "userAdmin");
      const cred = await second.auth().createUserWithEmailAndPassword(email, pass);
      await second.auth().signOut();
      await fs.doc("users/" + cred.user.uid).set({ name, email, role, active: true, createdAt: Date.now(), createdBy: me.uid });
      q("fbUName").value = q("fbUEmail").value = q("fbUPass").value = "";
      m.style.color = "#16794a"; m.textContent = name + " added as " + (ROLE_TXT[role] || role) + ".";
      await listUsers();
    } catch (err) { m.style.color = "#c0362c"; m.textContent = friendly(err); }
  }

  /* ---------- Import backup (admins) ----------
     Reads a "Warehouse backup YYYY-MM-DD.xlsx" made with ⤓ Download backup in the claude.ai version
     (sheets _json = every record, _files = attached photos/PDFs) and writes it into this database.
     Same record ids are kept, so running it again updates instead of duplicating. */
  const IMPORT_COLS = ["items","moves","receipts","batches","stocktakes","suppliers","prices","settings",
                       "xrefs","assets","assetMoves","personnel","maintJobs","maintVessels"];
  const XLSX_URL = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve();
    return new Promise((ok, bad) => { const sc = document.createElement("script"); sc.src = XLSX_URL; sc.onload = ok; sc.onerror = () => bad(new Error("Couldn't load the Excel reader")); document.head.appendChild(sc); });
  }
  function openImport() {
    let d = document.getElementById("fbImport");
    if (!d) {
      d = document.createElement("dialog"); d.id = "fbImport"; d.style.cssText = "border:0;border-radius:14px;padding:0;max-width:560px;width:calc(100% - 24px)";
      d.innerHTML = `<div style="padding:16px 20px;border-bottom:1px solid #e3e8ef;display:flex;justify-content:space-between;align-items:center"><b>Import backup</b><button type="button" id="fbIClose" style="font:inherit;padding:6px 12px;border-radius:8px;border:1px solid #d5dce6;background:#fff;cursor:pointer">Close</button></div>
        <div style="padding:18px 20px;display:flex;flex-direction:column;gap:12px;font-size:14px">
          <div>Choose the <b>Warehouse backup ….xlsx</b> file downloaded from the old system (Overview → ⤓ Download backup).
          Every record and attached photo is copied into this database. Records already here with the same id are updated, not duplicated.</div>
          <label style="display:inline-flex;align-self:flex-start;padding:10px 16px;border-radius:9px;background:#1d6fd8;color:#fff;font-weight:600;cursor:pointer">Choose backup file<input type="file" id="fbIFile" accept=".xlsx" hidden></label>
          <div id="fbIStat" style="white-space:pre-line;font-size:13.5px"></div>
        </div>`;
      document.body.appendChild(d);
      d.querySelector("#fbIClose").onclick = () => d.close();
      d.querySelector("#fbIFile").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) runImport(f); };
    }
    d.querySelector("#fbIStat").textContent = "";
    d.showModal();
  }
  async function runImport(file) {
    const st = document.getElementById("fbIStat"), say = t => { st.style.color = ""; st.textContent = t; };
    if (me.role !== "admin") { st.textContent = "Only admins can import."; return; }
    try {
      say("Reading " + file.name + "…");
      await loadXlsx();
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const js = wb.Sheets["_json"];
      if (!js) throw new Error("This file has no _json sheet – use a backup made with ⤓ Download backup.");
      const rows = XLSX.utils.sheet_to_json(js, { header: 1, raw: true }).slice(1), parts = {};
      for (const [c, p, ch] of rows) if (c) (parts[c] = parts[c] || []).push([Number(p), String(ch == null ? "" : ch)]);
      const cols = {};
      for (const [c, l] of Object.entries(parts)) { l.sort((a, b) => a[0] - b[0]); cols[c] = JSON.parse(l.map(x => x[1]).join("")); }
      const files = {}, fsh = wb.Sheets["_files"];
      if (fsh) for (const [id, p, type, data] of XLSX.utils.sheet_to_json(fsh, { header: 1, raw: true }).slice(1)) {
        if (!id) continue; (files[id] = files[id] || { type: type || "application/octet-stream", parts: [] }).parts.push([Number(p), String(data == null ? "" : data)]);
      }
      const summary = []; let done = 0, total = 0;
      for (const c of IMPORT_COLS) total += (cols[c] || []).length;
      for (const c of IMPORT_COLS) {
        const docs = cols[c] || []; let n = 0;
        for (let i = 0; i < docs.length; i += 300) {
          const b = fs.batch();
          for (const d of docs.slice(i, i + 300)) {
            const { _id, ...data } = d; if (!_id || (c === "settings" && _id === "adminCreated")) continue;
            b.set(fs.doc(c + "/" + _id), data); n++;
          }
          await b.commit(); done += Math.min(300, docs.length - i);
          say(`Copying records… ${done} of ${total}`);
        }
        summary.push(`${c}: ${n}`);
      }
      const skipped = Object.keys(cols).filter(c => !IMPORT_COLS.includes(c));
      const ids = Object.keys(files); let nf = 0, bad = 0;
      for (const id of ids) {
        try {
          const f = files[id]; f.parts.sort((a, b) => a[0] - b[0]);
          const b64 = f.parts.map(x => x[1]).join(""), n = Math.ceil(b64.length / PIECE) || 1;
          for (let i = 0; i < n; i++) await fs.doc("fileParts/" + id + "_" + i).set({ d: b64.slice(i * PIECE, (i + 1) * PIECE) });
          await fs.doc("files/" + id).set({ parts: n, type: f.type, size: Math.floor(b64.length * 3 / 4), at: Date.now(), imported: true, by: me.uid });
          nf++;
        } catch (e) { bad++; console.warn("file", id, e); }
        say(`Copying records… done (${total}).\nCopying photos and documents… ${nf + bad} of ${ids.length}`);
      }
      st.style.color = "#16794a";
      st.textContent = `Import finished.\n${total} records: ${summary.join(" · ")}\n${nf} photos/documents` + (bad ? ` (${bad} could not be copied)` : "") + (skipped.length ? `\nNot imported: ${skipped.join(", ")}` : "") + `\nThe pages update by themselves.`;
    } catch (e) { st.style.color = "#c0362c"; st.textContent = "Import stopped: " + friendly(e) + "\nNothing is lost – you can run the import again."; }
  }

  /* ---------- auth flow ---------- */
  function start() {
    auth.onAuthStateChanged(async user => {
      if (!user) { me = null; showLogin(); return; }
      try {
        let u = null;
        try {
          const d = await fs.doc("users/" + user.uid).get();
          u = d.exists ? d.data() : null;
          try { localStorage.setItem("fbMe", JSON.stringify({ uid: user.uid, ...u })); } catch (e) {}
        } catch (e) {
          // offline and not on this device yet: use the account details saved at the last sign-in
          let saved = null; try { saved = JSON.parse(localStorage.getItem("fbMe") || "null"); } catch (x) {}
          if (saved && saved.uid === user.uid) u = saved; else throw e;
        }
        if (!u) { await auth.signOut(); showLogin("This account has no access yet. Ask the warehouse admin to add you."); return; }
        if (u.active === false) { await auth.signOut(); showLogin("This account is switched off. Ask the warehouse admin."); return; }
        me = { uid: user.uid, name: u.name || user.email, email: user.email, role: u.role || "viewer" };
        hideLogin(); hideSplash();
        drawAccount(); offlineBadge(); drawOffTab();
        // keep file links and user names up to date
        fs.collection("files").onSnapshot(s => { s.docs.forEach(x => { const v = x.data(); if (v && v.url) fileUrls[x.id] = v.url; }); }, () => {});
        fs.collection("users").get().then(s => s.docs.forEach(x => { profiles[x.id] = { name: (x.data().name || "") }; }), () => {});
        readyResolve();
      } catch (err) { showLogin(friendly(err)); }
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();

  async function shrink(file) {
    try {
      const bmp = await createImageBitmap(file); const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      const out = await new Promise(r => c.toBlob(r, "image/jpeg", 0.82)); return out && out.size < file.size ? out : file;
    } catch (e) { return file; }
  }

  /* ---------- services the app asks for ---------- */
  const can = r => !!me && (r === "admin" ? me.role === "admin"
    : r === "withdraw" ? ["admin", "storekeeper", "withdrawer"].includes(me.role)
    : me.role === "admin" || me.role === "storekeeper");
  const services = {
    db: () => fs,
    user: () => ({
      id: async () => me && me.uid,
      me: async () => ({ id: me.uid, name: me.name }),
      isOwner: async () => can("admin"),
      canEdit: async () => can("edit"),
      can: async name => (/withdraw/.test(String(name)) ? can("withdraw") : /write|edit/.test(String(name)) ? can("edit") : null),
      profiles: async ids => { const o = {}; (ids || []).forEach(i => { o[i] = profiles[i] || { name: "" }; }); return o; },
    }),
    assets: () => ({
      upload: async blob => {
        if (!can("withdraw")) throw Object.assign(new Error("not allowed"), { code: "not_granted" });
        const id = "f" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        if (FILES === "storage" && storage) {
          const ref = storage.ref("files/" + id);
          await ref.put(blob, { contentType: blob.type || "application/octet-stream" });
          const url = await ref.getDownloadURL();
          fileUrls[id] = url;
          await fs.doc("files/" + id).set({ url, type: blob.type || "", size: blob.size || 0, by: me.uid, at: Date.now() });
          return { id, url, sizeBytes: blob.size, contentType: blob.type };
        }
        let b = blob;
        if (/^image\/(jpeg|png|webp|heic|heif)/.test(b.type || "") && b.size > 600 * 1024) b = await shrink(b);
        if (b.size > MAX_FILE) throw Object.assign(new Error("File too large (max 15 MB)"), { code: "too_large" });
        const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = rej; r.readAsDataURL(b); });
        const n = Math.ceil(b64.length / PIECE) || 1;
        for (let i = 0; i < n; i++) await fs.doc("fileParts/" + id + "_" + i).set({ d: b64.slice(i * PIECE, (i + 1) * PIECE) });
        await fs.doc("files/" + id).set({ parts: n, type: b.type || "", size: b.size || 0, by: me.uid, at: Date.now() });
        blobUrls[id] = URL.createObjectURL(b);
        return { id, url: blobUrls[id], sizeBytes: b.size, contentType: b.type };
      },
      read: async id => (await ensure(id)) || loadBlob(id),
    }),
    downloads: () => ({
      save: async ({ filename, data }) => {
        const blob = data instanceof Blob ? data : new Blob([data]);
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename || "download";
        document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      },
    }),
    // AI reading of slips/packing lists needs a server-side function with an API key (see docs/MIGRATION.md §5).
    sample: () => null,
  };
  window.claude = {
    use: async name => { await ready; const f = services[name]; return f ? f() : null; },
  };
})();
