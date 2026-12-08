# Warehouse Stock Control – Ocean Logistics Limited (Port Vila / Santo)

Single-file web app: everything (HTML, CSS, JavaScript) is in `app/index.html` (~2,500 lines).
Read `README.md` for what it does and `docs/MIGRATION.md` for the planned move to Firebase.

## Where it runs today
claude.ai artifact https://claude.ai/artifact/4yN7jccXnPYVjhRgWenneS
(slug `202a1493-0c44-4f1c-8d73-6d0363cdab07`). The page uses the claude.ai runtime through
`window.claude.use(name)` for `db`, `user`, `assets`, `downloads`, `sample` (see `init()` at the end).
Opened as a plain file, no data loads or saves.

## Current task: move to Firebase with email/password login
Follow `docs/MIGRATION.md`. Preferred design: an adapter (`app/claude-adapter.js`) that provides
`window.claude.use()` backed by Firebase, so the app logic stays unchanged. Ask the user for the
Firebase web config; never ask for or commit passwords, API keys or service-account files.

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
