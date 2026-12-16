# Sổ Chi Tiêu & Lịch Âm-Dương Implementation Plan

**Goal:** Build a zero-build, offline-first Vietnamese Mobile PWA combining personal expense management, Vietnamese Lunar-Solar calendar (UTC+7), holiday/death-anniversary expense checklists with year-over-year history, SVG charts, budgets, recurring transactions, debt ledger, savings jars, CSV/JSON export, and Light/Dark themes.

**Architecture:** Modular Vanilla JS (ES Modules) + single-file responsive mobile-first CSS + pure SVG icons & charts + LocalStorage state engine + Cache-first Service Worker. Served locally via `python -m http.server`.

**Tech Stack:** HTML5, CSS3, Vanilla JavaScript (ES2022 Modules), SVG, Web App Manifest, Service Worker, Python 3.14 (local server & PNG icon generator).

**Spec:** `docs/design.md`

## Global Constraints
- Zero build step, zero Node/npm dependencies, zero external CDN dependencies required for offline operation.
- Single available balance (`Tổng Thu - Tổng Chi`), Vietnamese UI & VND only.
- Debt/Savings linked transactions carry `excludeFromBudget: true` and system categories `sys_debt` / `sys_savings`; deleting source item cascades removal of linked transaction.
- CSV export MUST include UTF-8 BOM (`\uFEFF`) and both Solar and Lunar date columns.
- Lunar calendar MUST use UTC+7 (Ho Ngoc Duc algorithm), handle leap months cleanly (default to regular month for annual repeats), and clamp day 30 to day 29 in short lunar months.

## Review Focus (Key Edge Cases Verified in `tests/test.html`)
1. Shorthand Vietnamese amount parsing (`50k`, `1.5tr`, `1,5tr`, `2.25m`, invalid/negative strings).
2. Lunar calendar accuracy across 12+ Vietnamese milestones (Tet 2024–2028, leap months 2023/2025/2028, `2026-12-16 -> 08/11/2026`, day 30 short-month clamping).
3. Event-expense checklist sync: checking an item creates a linked transaction for that occurrence year, updates actual spend, shows previous-year history on next year's occurrence, and deleting/unlinking cleans up consistently.
4. Debt & Savings accounting: linked transactions adjust Available Balance, do NOT count toward Monthly Budget or Consumption Expense Charts, and cascade-delete cleanly.
5. Recurring transaction processor deduplication (no double entries across reloads) & CSV UTF-8 BOM + comma/quote escaping.

## Tasks
- [ ] **Task 1:** Core utilities (`js/utils.js`), SVG icon library (`js/icons.js`), Vietnamese Lunar Calendar & holiday/event engine (`js/lunar.js`).
- [ ] **Task 2:** State store, accounting rules, recurring engine, event-checklist linking, CSV/JSON export/import, and relative sample-data generator (`js/store.js`).
- [ ] **Task 3:** Pure SVG Donut & Bar charts (`js/charts.js`) and Mobile-first Light/Dark design system (`css/styles.css`).
- [ ] **Task 4:** Views & Modals (`js/views/home.js`, `js/views/calendar.js`, `js/views/reports.js`, `js/views/plan.js`, `js/views/modals.js`) and App Shell (`js/app.js`, `index.html`).
- [ ] **Task 5:** PWA assets (`manifest.webmanifest`, `sw.js`, generated PNG icons) and Automated Test Suite (`tests/test.html`).
- [ ] **Task 6:** Run automated tests & live mobile browser verification with screenshots of all key views.
