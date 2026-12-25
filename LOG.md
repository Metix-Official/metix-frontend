# Log

Working context for this repository, newest first. This is a handoff document for the next
session — it records what the code cannot say for itself.

> Maintained under Structure. Append after completing a unit of work.
> Record why, what was rejected, gotchas, and where you stopped — not a diff summary.
> Keep 10 entries verbatim; compact the rest into Consolidated history. Delete lines whose
> value has expired.

---

## 2026-12-25 — Owner DOKU Settlement Gate (Pending Settlement vs Withdrawable Balance)

**Did:**
- Backend (`metix-api`):
  - Added migration [2026_12_25_160000_add_settlement_columns_to_orders_table.php](file:///Users/lutfifahri/Developer/metix-api/database/migrations/2026_12_25_160000_add_settlement_columns_to_orders_table.php) adding `settlement_status` (default `PENDING_SETTLEMENT`), `settled_at`, `settled_by`, and `settlement_note` on `orders`, backfilling `PAID` orders prior to `2026-12-24 00:00:00` as `SETTLED` and keeping orders from 24 Dec onwards in `PENDING_SETTLEMENT`.
  - Updated [Order.php](file:///Users/lutfifahri/Developer/metix-api/app/Models/Order.php), [WithdrawalService.php](file:///Users/lutfifahri/Developer/metix-api/app/Services/Organizer/WithdrawalService.php), [OwnerWithdrawalController.php](file:///Users/lutfifahri/Developer/metix-api/app/Http/Controllers/Api/V1/Owner/OwnerWithdrawalController.php), [EoDashboardService.php](file:///Users/lutfifahri/Developer/metix-api/app/Services/Dashboard/EoDashboardService.php), and [routes/api.php](file:///Users/lutfifahri/Developer/metix-api/routes/api.php):
    - Restricted EO withdrawable balance (`available_balance`, `available_ticket_sales_balance`, `available_tax_balance`) strictly to `SETTLED` orders while surfacing net `pending_settlement_balance` separately.
    - Added Owner endpoints `GET /api/v1/owner/settlements/pending` (grouped by date + EO) and `POST /api/v1/owner/settlements/confirm` (1-click per-date or settle-all confirmation with row locks).
  - Updated [WithdrawalTest.php](file:///Users/lutfifahri/Developer/metix-api/tests/Feature/Api/V1/WithdrawalTest.php) covering settlement hold, blocked withdrawals on unsettled orders, and Owner 1-click settlement confirmation (26 PHPUnit tests, 287 assertions passed).
- Frontend (`metix-frontend`):
  - Added `ApiPendingSettlementBatch`, `fetchOwnerPendingSettlements`, and `confirmOwnerSettlement` in [src/lib/api.ts](file:///Users/lutfifahri/Developer/metix-frontend/src/lib/api.ts).
  - Updated [src/app/dashboard/withdrawals/page.tsx](file:///Users/lutfifahri/Developer/metix-frontend/src/app/dashboard/withdrawals/page.tsx) with Owner's **Konfirmasi Dana Masuk dari DOKU (Settlement ke ATM)** panel + confirmation modal, and EO's **Menunggu Settlement Pembayaran** card + modal notice.

**Why:**
- DOKU Checkout only sends payment `SUCCESS` webhooks and settles funds to Owner's bank/ATM on T+1/T+2 business days (delayed further on national holidays). Gating withdrawable EO balance behind Owner's 1-click ATM receipt confirmation guarantees EO can never withdraw funds that have not yet arrived in Owner's bank account.

**Watch out:**
- Must run `php artisan migrate --force` on VPS (`/var/www/metix-api`) so orders before 2026-12-24 are backfilled `SETTLED` and orders from 2026-12-24 onwards enter `PENDING_SETTLEMENT`.

---

## 2026-12-25 — Split Withdrawal with 100% Ticket Sales, 5% Local Tax & Real Payment-Method Platform Fee Breakdown

**Did:**
- Backend (`metix-api`):
  - Added migration [2026_12_22_200000_add_fund_breakdown_columns_to_withdrawals_table.php](file:///Users/lutfifahri/Developer/metix-api/database/migrations/2026_12_22_200000_add_fund_breakdown_columns_to_withdrawals_table.php) adding `withdrawal_type`, `ticket_sales_amount`, and `tax_amount` to `withdrawals` and backfilling legacy records as `TICKET_SALES`.
  - Updated [WithdrawalService.php](file:///Users/lutfifahri/Developer/metix-api/app/Services/Organizer/WithdrawalService.php), [Withdrawal.php](file:///Users/lutfifahri/Developer/metix-api/app/Models/Withdrawal.php), [StoreWithdrawalRequest.php](file:///Users/lutfifahri/Developer/metix-api/app/Http/Requests/Api/V1/Organizer/StoreWithdrawalRequest.php), [WithdrawalResource.php](file:///Users/lutfifahri/Developer/metix-api/app/Http/Resources/Api/V1/WithdrawalResource.php), [OwnerWithdrawalController.php](file:///Users/lutfifahri/Developer/metix-api/app/Http/Controllers/Api/V1/Owner/OwnerWithdrawalController.php), and [EoDashboardService.php](file:///Users/lutfifahri/Developer/metix-api/app/Services/Dashboard/EoDashboardService.php):
    - Aligned withdrawal accounting 1:1 with `PaymentFeeCalculator`: EO can withdraw 100% of net ticket sales (`available_ticket_sales_balance`) and 100% of collected 5% local tax (`available_tax_balance`), either separately or combined in one request, with strict per-bucket validation and row-level locking.
    - Kept real payment-method platform fees (`orders.platform_fee`, covering QRIS tiered 5.9%–7%, E-Wallet 9%, VA 5%+Rp4.500, Credit/Debit Card 7.8%+Rp2.000, Alfamart 5%+Rp6.500, Paylater 7.5%) permanently locked as platform revenue (`platform_fee_total`) and exposed `payment_method_breakdown` plus `total_gross_collected` on both EO and Owner withdrawal endpoints (including per-EO `organizer_balance` for Owner verification).
  - Expanded [WithdrawalTest.php](file:///Users/lutfifahri/Developer/metix-api/tests/Feature/Api/V1/WithdrawalTest.php) and verified 25 PHPUnit tests (256 assertions) pass.
- Frontend (`metix-frontend`):
  - Updated [src/lib/api.ts](file:///Users/lutfifahri/Developer/metix-frontend/src/lib/api.ts) (`ApiPaymentMethodBreakdown`, `ApiWithdrawalBalance`, `ApiOwnerWithdrawalSummary`, `ApiWithdrawal`, `createWithdrawalRequest`, `fetchOwnerWithdrawals`).
  - Updated [src/app/dashboard/withdrawals/page.tsx](file:///Users/lutfifahri/Developer/metix-frontend/src/app/dashboard/withdrawals/page.tsx):
    - Kept EO view focused exclusively on EO funds: 2 balance cards (Ticket Sales + 5% Tax), a 1-line EO balance equation (`Total Hak − Sudah Ditarik = Sisa Siap Ditarik`), and a simplified withdrawal modal (direct `Tarik Semua Tiket` & `Tarik Semua Pajak 5%` controls + live remaining balance calculator) with platform fees hidden/kept automatically.
    - Preserved full 3-bucket allocation (Ticket Sales, 5% Local Tax, Locked Platform Fee) plus the per-payment-method breakdown table and per-EO verification card exclusively on the Owner view.
- Verified with `npx tsc --noEmit` (0 errors) and `npm run build` (34/34 routes).

**Why:**
- Deducting a flat 7% from `net_subtotal` double-charged platform fees because buyers already pay tiered `platform_fee` on top of ticket price and 5% local tax. Using real order `platform_fee` and `local_tax_amount` per payment method keeps EO ticket balances whole and gives EO and Owner exact transparency at withdrawal time.

**Watch out:**
- Ensure `php artisan migrate --force` is run on VPS (`/var/www/metix-api`) when deploying backend changes (service code also guards new columns via `Schema::hasColumn`).

---

## 2026-12-04 — Mobile Checkout Bottom Card Across Steps 1–3 & Available-Only Ticket Filter

**Did:**
- Updated [src/app/events/[id]/checkout/EventCheckoutClient.tsx](file:///d:/metix-frontend/src/app/events/%5Bid%5D/checkout/EventCheckoutClient.tsx):
  - Filtered out sold-out (`isTicketTypeSoldOut`) and expired tickets from checkout (`availableCheckoutTickets` and Step 1 ticket list), showing only available tickets.
  - Replaced separate top mobile stepper and standalone Step 1/Step 2 docks with a unified fixed mobile bottom checkout card (`sm:hidden rounded-t-3xl`) embedding the compact `1. Data & Tiket • 2. Pembayaran • 3. E-Ticket` stepper across all 3 steps.
  - Placed an expandable, scrollable available-ticket tray directly above the `"Saya menyetujui Ketentuan Layanan & Kebijakan Privasi Metix"` checkbox in the mobile Step 1 bottom card and hid the tall duplicate mobile Step 1 ticket list (`hidden sm:block`).
  - Added inline collapsible fee breakdown (`Rincian`) inside Step 2 mobile bottom card (hiding duplicate desktop `Rincian Pembayaran` card on mobile), bounded mobile VA bank grid height (`max-h-[164px]`), tightened Step 1–3 card paddings and Step 3 QR sizing, and surfaced Step 3 `PAID`/`PENDING` primary CTAs inside the fixed mobile bottom card (`Footer` hidden on mobile).
- Verified with `npx tsc --noEmit` (exit 0).

**Why:**
- Mobile buyers previously had to scroll extensively past sold-out categories, long form sections, payment fee breakdowns, and tall Step 3 confirmation layouts to find step progress, available tickets, and final actions. Keeping Steps 1–3 controls and available ticket selection pinned inside one compact bottom card keeps checkout reachable with minimal scrolling.

---

## 2026-12-04 — Add Android-Style Mobile Bottom Navigation for Buyer & Owner

**Did:**
- Unified and replaced `BuyerMobileBottomNav.tsx` with [src/components/layout/MobileBottomNav.tsx](file:///d:/metix-frontend/src/components/layout/MobileBottomNav.tsx) supporting mobile bottom tabs (`lg:hidden`) keyed by role (`ROLE_BOTTOM_TABS`):
  - `BUYER`: `Dashboard`, `Transfer Tiket`, elevated center `Tiket Saya`, `Profil`, `Pengaturan` (drawer hidden on mobile for Buyer).
  - `OWNER`: `Dashboard`, `User`, `Order`, `Payment`, `Persetujuan Dana` (keeping the 3-line hamburger toggle and full mobile slide-out drawer intact in `Header.tsx` and `Sidebar.tsx` for full 13-menu access).
- Updated [src/components/layout/DashboardLayout.tsx](file:///d:/metix-frontend/src/components/layout/DashboardLayout.tsx) to use `hasMobileBottomNav(user)` for bottom padding (`pb-24 lg:pb-6`) and render `<MobileBottomNav user={user} />`.
- Removed obsolete `src/components/layout/BuyerMobileBottomNav.tsx` and verified with `npx tsc --noEmit` (0 errors).

**Why:**
- Owner requested quick mobile bottom navigation with icons for top executive workflows alongside the 3-line full menu drawer, unified cleanly without duplicating nav rendering logic.

---

## 2026-11-25 — Unify Net Ticket Omzet & Real Fees Across Dashboard, Reports & Ticket-Category

**Did:**
- Eliminated the `Rp 340.000` BayFest promo-discount discrepancy between `/dashboard` (`Rp 190.114.200` gross pre-discount) and `/dashboard/reports` (`Rp 189.774.200` net post-discount):
  - Backend (`D:\metix-api`):
    - Updated [OwnerDashboardService.php](file:///D:/metix-api/app/Services/Dashboard/OwnerDashboardService.php#L103-L130) `ticket_types_by_event` so `total_revenue` computes `orders.net_subtotal` (and added `total_discount`, `total_bruto`), matching `total_ticket_net` and `/dashboard/reports`.
    - Updated [EoDashboardService.php](file:///D:/metix-api/app/Services/Dashboard/EoDashboardService.php#L244-L280) `ticket_types_by_event` to also reflect `orders.net_subtotal`.
  - Frontend (`d:\metix-frontend`):
    - Renamed the Owner breakdown column in [src/app/dashboard/page.tsx](file:///d:/metix-frontend/src/app/dashboard/page.tsx) to `Omzet Tiket (Net)` with promo discount indicator (`Diskon: -Rp ...`) and passed `?event_id=...` on the `Rincian` link.
    - Updated [src/app/dashboard/reports/ticket-category/page.tsx](file:///d:/metix-frontend/src/app/dashboard/reports/ticket-category/page.tsx) to split `net_subtotal`, `tax_amount`, and real `platform_fee` across active tickets using integer remainder allocation, removing the forced 7% override.
- Verified parity across `OwnerDashboardService`, `EoDashboardService`, `/dashboard/reports`, and `npx tsc --noEmit` (0 errors).

**Why:**
- `/dashboard` showed pre-discount gross subtotal while `/dashboard/reports` showed post-discount net subtotal, causing conflicting numbers for the same event. Now `/dashboard`, `/dashboard/reports`, and `/dashboard/reports/ticket-category` match to the exact Rupiah.

---

## 2026-11-25 — Fix /dashboard/reports Initial National Data Load, Real Fees & CSV Totals

**Did:**
- Updated [src/app/dashboard/reports/page.tsx](file:///d:/metix-frontend/src/app/dashboard/reports/page.tsx) and [src/lib/api.ts](file:///d:/metix-frontend/src/lib/api.ts):
  - Removed the early empty-order guard when `selectedEventId === 'all'`, loading `PAID` orders for both `OWNER` (national platform summary across all events) and `EO` (all published EO events) on initial render so KPI cards and formula banner show real figures instead of `Rp 0` / `0 Pcs`.
  - Updated `fetchSalesReportData` (`per_page=100` on `fetchMyEvents`) and extracted a shared `getOrderFinancials` helper preserving explicit `0` values for `local_tax_amount` and `platform_fee` without forcing fallback `0.07` / `0.05` math.
  - Changed the accounting formula banner and CSV summary from `Fee Platform 7%` to `Fee Platform (Riil)` / `Fee Platform Riil`.
  - Fixed the 2-column alignment shift on the CSV `TOTAL AKUMULASI` row (aligned all 21 columns with header) and corrected expanded ticket sub-row ratio to use `netSubtotal`.
- Verified with `npx tsc --noEmit` (0 errors) and backend report verification.

**Why:**
- Initial `/dashboard/reports` load rendered `Rp 0` across all metrics, labels still referenced flat 7% fee instead of real tiered `orders.platform_fee`, and CSV export totals were misaligned by 2 columns.

---

## 2026-11-25 — Align Owner Dashboard Platform Commission & Tax with Real Order Data

**Did:**
- Switched platform commission and local tax metrics across backend and frontend from hardcoded percentages (`0.05` / `0.07`) to exact database aggregates from `PAID` orders (`orders.platform_fee` and `orders.local_tax_amount`).
- Backend (`D:\metix-api`):
  - In `OwnerDashboardService.php`, restored global `platform_commission` to `$paidOrders->sum('platform_fee')` and updated per-event `ticket_types_by_event` breakdown to sum actual `platform_fee` and `local_tax_amount` per event from paid orders (preserving tiered QRIS 5.9%–7%, VA 5%+Rp4.500, E-Wallet 9%, etc.).
- Frontend (`d:\metix-frontend`):
  - In `src/lib/api.ts`, removed the hardcoded 7% fallback on `commissionEarned` and aligned `taxCollected` with `revenue.tax_collected`.
  - In `src/app/dashboard/page.tsx`, kept global `Revenue Platform` on `total_gross`, renamed card & column headers to "Komisi Platform" / "Komisi Metix (Riil)" alongside "Pajak Daerah (5%)", and prevented `eventsList` merge from overwriting real backend commission/tax values.
- Verified backend `OwnerDashboardService` output and ran frontend TypeScript check (`npx tsc --noEmit`) with 0 errors.

**Why:**
- Metix platform revenue comes from tiered/method-specific checkout fees stored in `orders.platform_fee`, not a flat 7% or 5% rate. Using real DB sums guarantees consistency between global and per-event dashboard views.

---

## 2026-11-24 — Fix Owner Dashboard Multi-EO & Multi-Event Metrics & Filter Approval

**Did:**
- Investigated and resolved the root cause of "Organisasi Bayfest" showing 0 sold tickets and Rp 0 revenue in the Owner Dashboard breakdown table and filtered metrics cards.
- Backend fix (`D:\metix-api`):
  - In `OwnerEventController.php`, eager-loaded `ticketTypes` on `Event::query()` so `EventResource` serializes ticket categories for platform master events.
  - In `OwnerDashboardService.php`, grouped paid orders by `event_id` to provide actual gross revenue (`$eventPaidOrders`), commission (5%), and organizer name in `ticket_types_by_event`.
- Frontend fix (`d:\metix-frontend`):
  - In `src/lib/api.ts`, preserved `ticket_types_by_event` on top-level `DashboardResponse` and added `per_page` query parameter handling to `fetchOwnerOrganizers`.
  - In `src/app/dashboard/page.tsx`, updated Owner initial data fetch to request approved organizers (`status: 'ACTIVE', per_page: 100`).
  - Restricted the "Pilih Mitra Event Organizer (EO)" select dropdown to only display active/approved organizers (`status === 'ACTIVE' || status === 'APPROVED'`), preventing unapproved or rejected organizers from appearing.
  - Linked `ownerEventPerformanceList` and reactive stat cards to `ticket_types_by_event` and `eventsList`, accurately displaying BayFest (1.421 tickets sold, 10.700 quota, Rp 211.789.376 gross omzet, +Rp 10.589.469 platform commission).
- Verified with TypeScript typecheck (`npx tsc --noEmit`) with 0 errors.

**Why:**
- Backend eager-loading was omitting ticket types, API payload wrapping caused frontend state to fall back to unpopulated arrays, and the organizer selector previously included all unapproved/rejected organizer records.

---

## 2026-11-17 — Upgraded Next.js to 16.4.6 (Security Patch)

**Did:**
- Upgraded `next` from `16.4.1` to `16.4.6` in `package.json` and lockfile.
- Ran TypeScript verification gate (`npx tsc --noEmit`) with 0 errors.

**Why:**
- To patch a known security advisory present in Next.js 16.4.1.

---

## 2026-11-13 — Repo Hygiene Cleanup (/st-clean)

**Did:**
- Removed accidental leftover file `toArray())` from repository root via atomic chore commit.

**Why:**
- File was a stray PHP PsySH parse error log from backend work, unused by this frontend project.

---

## 2026-11-13 — Installed Structure Plugins & Bootstrapped GEMINI.md

**Did:**
- Installed `structure-plugins` (including `structure-core` and `code-mentor`) into `.agents/plugins/` and registered all 23 skills in `.agents/skills/`.
- Converted all `CLAUDE.md` / `claude.md` templates, commands, and rules references to `GEMINI.md`.
- Bootstrapped project governance artifacts: `GEMINI.md`, `CODINGSTYLE.md`, `DESIGN.md`, and `docs/adr/`.

**Why:**
- To enable project governance, ADR gating, commit workflows, and verification discipline directly in Antigravity / Gemini for `metix-frontend`.

**Watch out:**
- Workspace skills in `.agents/skills/` are auto-discovered by Antigravity in this project.
- Slash commands like `/st-init`, `/st-status`, `/st-check`, `/st-adr`, `/st-commit` are mapped to executable skills.

**Next:**
- Use `/st-status` at any time to verify document freshness and project hygiene.

---

## 2026-11-12 — Ticket Management Active / Sold Out Sorting & Identity Select

**Did:**
- Implemented ticket and category sorting by status priority (`ACTIVE` top, `SOLD_OUT` bottom) in both EO modal (`EoEventsView.tsx`) and Owner/EO ticket management (`/dashboard/events/[id]/tickets/page.tsx`).
- Created shared helper `groupAndSortTicketTypes` and `getTicketManagementStatus` in `src/lib/api.ts`.
- Integrated Shadcn `Select` for buyer identity types (KTP/Passport) on `/events/[id]/checkout`.

**Watch out:**
- Both total quota and available stock determine effective `SOLD_OUT` status even if raw DB status is `ACTIVE`.

---

## Consolidated history

- **2026-11:** Ticket categories filtering, ticket category detail report page, checkout ticket priority sorting.
