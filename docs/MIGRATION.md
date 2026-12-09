# Moving Warehouse Stock Control off claude.ai (Firebase + username/password login)

Goal: the same app, on its own web address, with its own database, file storage and
email + password login for the Ocean Logistics team. Nobody needs a Claude account.

The team keeps using the claude.ai version until the new one is tested and the final
data is imported. Nothing here changes the live system.

---

## 1. How the app talks to claude.ai today

All 2,500 lines of `app/index.html` reach claude.ai through **one** entry point,
`window.claude.use(name)`, for five services. They are set up in `init()` near the
end of the file (search `claude.use(`).

| Service | Variable in app | What the app calls | Firebase replacement |
|---|---|---|---|
| `db` | `db` | `collection(c)`, `doc(path)`, `.where()`, `.orderBy()`, `.limit()`, `.get()`, `.onSnapshot()`, `.set()`, `.update()`, `.delete()`, `.add()`, `db.batch()` | **Cloud Firestore** (compat SDK – same method names) |
| `user` | `userApi` | `id()`, `isOwner()`, `canEdit()`, `can(name)`, `profiles(ids)` | **Firebase Auth** + `users/{uid}` records with `name` and `role` |
| `assets` | `assetsApi` | `upload(blob)` → `{id,url}`, `read(id)` → Blob; pages show files at `fileHref(id)` (= `/_blob/<id>`) | **Cloud Storage** at `files/<id>` |
| `downloads` | `downloadsApi` | `save({filename,data})` | Plain browser download (`<a download>`) – works on a normal website |
| `sample` | `sampleFn` | `sampleFn.json(prompt, {images})`, `sampleFn.limits()` – Claude reads slips, packing lists, invoices | A small **Cloud Function** that calls the Anthropic API with the company's API key (key stays on the server) |

## 2. The approach: an adapter, not a rewrite

Add one file, `app/claude-adapter.js`, loaded **before** the app script, that defines
`window.claude = { use(name) }` and returns Firebase-backed objects with the same
shape as above. The app code then runs almost unchanged.

Changes needed inside `index.html`:
1. Load Firebase (compat SDK from cdnjs/gstatic) + `claude-adapter.js` + `firebase-config.js`.
2. `fileHref(id)`: today returns `/_blob/<id>` synchronously. Storage download URLs are
   async, so the adapter keeps a `fileUrls` map (doc `files/{id}` → `url`) loaded at start;
   `fileHref(id)` returns `fileUrls[id]`. The import script and `assets.upload` write that doc.
3. Remove the "Open this page in claude.ai…" banner and the claude.ai-only sharing notes.
4. Add the login screen and the Log out button (section 3).

## 3. Login, log out and roles

- **Login page**: email + password (Firebase Auth `signInWithEmailAndPassword`),
  "Forgot password?" (`sendPasswordResetEmail`). Shown whenever nobody is signed in.
- **Log out**: button at the bottom of the side menu, next to the signed-in name (`signOut`).
- **Roles** in `users/{uid}`: `{ name, email, role: "admin" | "storekeeper" | "viewer", active }`.
  - `admin`: everything, plus a **Users** page (add person, set role, disable).
  - `storekeeper`: receive, withdraw (incl. QR + photos), stocktake, Week+1 jobs, purchase list.
  - `viewer`: read only (the app already greys out actions when `canEdit()` is false).
- Map to the app: `userApi.canEdit()` → role is admin/storekeeper; `isOwner()` → admin;
  `can("data.write")` → admin/storekeeper; `id()` → Firebase uid; `profiles(ids)` → names from `users`.
- Security is enforced by `firebase/firestore.rules` and `firebase/storage.rules`
  (draft included), not only by hiding buttons.
- Records keep `by: <uid>`. After import, the old claude.ai ids in `by` fields will not
  match Firebase uids; show them as "Imported (claude.ai)" or map them in the import.

## 4. Data

- Collections (keep names and record ids): `items, moves, receipts, batches, stocktakes,
  suppliers, prices, settings, xrefs, assets, assetMoves, personnel, maintJobs, maintVessels`.
- New: `users` (roles), `files` (fileId → download URL).
- Export: **Overview → ⤓ Download backup** in the claude.ai app. One .xlsx with every
  record (`_json` sheet) and every attached photo/PDF (`_files` sheet).
- Import: `tools/import-backup.mjs` (tested on a sample in the same format):
  ```
  cd tools && npm install
  node import-backup.mjs "Warehouse backup 2026-12-09.xlsx" --dry-run
  node import-backup.mjs "Warehouse backup 2026-12-09.xlsx" --key service-account.json --bucket <project-id>.appspot.com
  ```
  Then add the `files/{id}` URL docs (step 2.2) – extend the script once Storage is set up.
- **Never commit backups or the service-account key** (`.gitignore` covers both).

## 5. AI reading of slips and packing lists

- Needs an Anthropic API key (paid per use). Put it in a Cloud Function secret, never in the page.
- Function `readDocument`: receives prompt + images from the signed-in app, checks the user's role,
  calls the Anthropic Messages API, returns JSON. The adapter's `sample.json()` calls it.
- Without it, everything else works; staff type withdrawals and deliveries by hand. QR scanning
  does not need AI.

## 6. Hosting

Either works with the GitHub repo:
- **Firebase Hosting** (recommended – same project as the database): `firebase deploy`.
- **GitHub Pages**: publish the `app/` folder; Firebase still provides database, login and storage.

## 7. Order of work

1. ☑ Firebase project **OLL Warehouse** (`oll-warehouse`) created; Web app "OLL Warehouse web" registered (config in `app/firebase-config.js`);
   Email/Password sign-in enabled; Firestore (Standard, production mode) in **australia-southeast1 (Sydney)** – 9 Dec 2026.
   Files: kept **inside Firestore** (`files` + `fileParts`, split into 700 KB pieces; photos are shrunk to 1600 px) –
   no Blaze plan needed. To use Cloud Storage instead later: enable Blaze + Storage, set `window.FIREBASE_FILES="storage"`
   in `web/firebase-config.js`, publish `firebase/storage.rules`, and import with `--bucket`.
2. ☑ `web/claude-adapter.js` + `web/firebase-config.js`: login page, Forgot password, first-admin setup, Log out, Users manager (admins).
   `web/index.html` is generated from `app/index.html` with `node tools/build-web.mjs` (run after every app change).
   Tested end-to-end against an in-memory Firebase stand-in (setup → app loads → add storekeeper → log out).
3. ☑ Firestore rules published in the console (9 Dec 2026). First admin is created from the login page ("First time setup"),
   which works only once. Rules re-published with `fileParts` (9 Dec 2026).
4. ☐ Download backup from claude.ai (now includes person photos) → sign in to the website as admin →
   **Import backup** (bottom of the menu) → choose the file. Data goes straight from the admin's computer into
   Firestore; `tools/import-backup.mjs` remains as a command-line alternative.
5. ☐ Test with 2–3 staff: receive, withdraw (QR + photos), stocktake, Week+1, purchase list, reports.
6. ☐ (Optional) Cloud Function + API key for AI reading.
7. ☐ Final backup from claude.ai → re-import → switch the team to the new address.

## 8. Things to keep working (already in the app)

- Every stock change goes through `postMove(...)` so it has a history line.
- Withdrawals need both the withdrawal-list photo and the person photo.
- QR labels encode `…#wd-<itemId>`; after the move, labels must point at the new address.
  The import keeps item ids, so the code part stays valid – only the web address in the label changes.
  Reprint labels with the new address (or make the label hold just `wd-<itemId>`; the in-app scanner reads both).
- Two warehouses: `items.wh` = "Port Vila" (default) or "Santo".
