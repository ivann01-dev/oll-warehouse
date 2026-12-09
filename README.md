# Warehouse Stock Control – Ocean Logistics Limited

Stock control for the **OLL Port Vila** and **OLL Santo** warehouses: what is in stock,
what comes in, what goes out and to whom, and what needs to be bought.

## What it does

| Menu | Purpose |
|---|---|
| **Overview** | Stock position, items below minimum, deliveries waiting, full backup download |
| **Inventory** – Warehouse Items, Stocktake, Assets Designation (tools) | Every item with code, bin, warehouse, quantity, L/pail and total litres; counting; tools issued to people |
| **Stock movement** – Receiving, Withdrawals, Stock in / out | Supplier deliveries (from packing list / invoice), withdrawal slips, QR-scan withdrawals, full movement log |
| **Purchasing** – To purchase, Suppliers, Supplier prices | What to order / on order, supplier list and price history |
| **Planning** – Week+1 maintenance | Next week's jobs per vessel/team with the spares they need |
| **Reference & reports** – Filter cross reference, History, Monthly report | Filter equivalents, every document and withdrawal, monthly summary |

Rules built in:
- Every stock change is recorded with who, when, where used and why.
- A withdrawal is only registered with a **photo of the withdrawal list** and a **photo of the person** withdrawing.
- Items can carry **QR labels**: scan the label, enter the quantity, done.

## Where it runs today

The live system is a claude.ai app (artifact) owned by the warehouse officer. It uses
claude.ai for its database, file storage, sign-in and AI reading of slips. This repository
holds the program so it is kept safe, version-controlled, and can be moved to the
company's own hosting.

**`app/index.html` does not save data when opened on its own** – it needs either
claude.ai (today) or the Firebase backend described in [`docs/MIGRATION.md`](docs/MIGRATION.md).

## Repository layout

```
app/index.html            the complete app as it runs on claude.ai (one file: HTML, CSS, JavaScript)
web/                      the stand-alone website version: open web/index.html on any static host
  index.html              generated from app/index.html by tools/build-web.mjs – don't edit by hand
  claude-adapter.js       connects the app to Firebase: login, Log out, users & roles, database, files
  firebase-config.js      which Firebase project to use (OLL Warehouse, oll-warehouse)
docs/MIGRATION.md         plan to run it on Firebase with username/password login and roles
firebase/firestore.rules  draft database security rules (admin / storekeeper / viewer)
firebase/storage.rules    draft rules for photos and documents
tools/import-backup.mjs   loads a "Warehouse backup ….xlsx" into Firebase
tools/build-web.mjs       rebuilds web/index.html after a change to app/index.html
CLAUDE.md                 notes for Claude Code when working on this repository
```

## Company data

No stock data, photos or keys are stored in this repository. Data is exported from the
app with **Overview → ⤓ Download backup** and kept somewhere safe (not on GitHub).

## Install on iPhone / Android (app icon)
The website is an installable web app (manifest + service worker in `web/`).
- iPhone: open https://ivann01-dev.github.io/oll-warehouse/ in **Safari** → Share → **Add to Home Screen** → Add.
- Android: open it in Chrome → ⋮ menu → **Install app** / Add to Home screen.
It opens full screen with the OLL Warehouse icon. Records still need an internet connection.
Icons are in `web/icons/`; bump `CACHE` in `web/sw.js` if a cached shell file ever looks stale.
