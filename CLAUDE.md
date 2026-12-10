# Warehouse Stock Control – Ocean Logistics Limited (Port Vila / Santo)

Single-file web app: everything (HTML, CSS, JavaScript) is in `app/index.html` (~2,500 lines).
Read `README.md` for what it does and `docs/MIGRATION.md` for the planned move to Firebase.

## Where it runs today
claude.ai artifact https://claude.ai/artifact/4yN7jccXnPYVjhRgWenneS
(slug `202a1493-0c44-4f1c-8d73-6d0363cdab07`). The page uses the claude.ai runtime through
`window.claude.use(name)` for `db`, `user`, `assets`, `downloads`, `sample` (see `init()` at the end).
Opened as a plain file, no data loads or saves.

## Website version (Firebase project `oll-warehouse`, Sydney)
- `web/` is the stand-alone site served by GitHub Pages (root `index.html` redirects to `web/`).
- `web/index.html` is GENERATED from `app/index.html` by `node tools/build-web.mjs` – edit `app/index.html`,
  then rebuild; never edit `web/index.html` by hand.
- `web/claude-adapter.js` provides `window.claude.use()` backed by Firebase (Firestore compat SDK, Auth),
  plus the login page, first-admin setup, Log out and the Users manager. Files are stored in Firestore
  (`files` + `fileParts`) unless `window.FIREBASE_FILES="storage"`.
- Security rules: `firebase/firestore.rules` (published in the console). Keep them in step with the adapter.
- Roles (users/{uid}.role): admin, storekeeper, withdrawer ("Withdraw only": withdrawals with both photos, rest view only;
  app checks `user.can("stock.withdraw")`, controls marked `.wd` stay visible in read-only), viewer.
- App icon / manifest tags must sit inside `<head>` (build-web.mjs `pwaHead`); rename icon files (-vN) when the icon changes.
- Offline (website): Firestore persistence + `track()` in the adapter (saves count as done after 60 ms offline, badge #fbOffline);
  sw.js caches the app files and CDN libraries; postMove uses `db.increment` when present (website) so offline withdrawals add up.
- Never commit passwords, service-account keys or company data backups.

## Data (database collections)
items, moves, receipts, batches, stocktakes, suppliers, prices, settings, xrefs,
assets, assetMoves, personnel, maintJobs, maintVessels (+ users, files after the move).

Key fields:
- `items`: sku (CON-/ITM-/SPR-/FLT-/TOL-/OTH-####), name, category (Item, Spare, Consumable, Tool, Other),
  partNo, spec, unit (pcs, kg, L, pail, set…), location, wh ("Port Vila" | "Santo"; missing = Port Vila),
  qty, minLevel, maxLevel, supplierId, usedOn, purchase {qty,status:"to order"|"ordered",poNo},
  litresPerUnit, totalLitresFirstList, batchNo, expiry, qrCode ("wd-<id>").
- `moves`: type IN / OUT / ADJ, itemId, sku, name, unit, qty, delta, balance, ref, party, vessel, purpose,
  note, source, at, photoIds[] (person photos), fileId (withdrawal list photo).
- `receipts`: status pending|done, fileId, lines[{itemId, description, spec, partNo, unit, qtyListed,
  qtyReceived, unitPrice, …}].
- `maintJobs`: Week+1 maintenance jobs (no MJ-####, vessel/team, week = Monday date, status, parts[]).

## Rules to keep
- Stock always changes through `postMove(...)` so every change has a history line.
- OUT moves from the app require a withdrawal-list photo and a person photo.
- QR labels encode `…#wd-<itemId>`; the in-app scanner also accepts plain `wd-<itemId>`.
- Theme tokens are defined for light and dark; keep both working. Menu groups are collapsible (`.nav-grp`).
- Test changes before publishing; publishing an older copy over the live one undoes newer edits.
