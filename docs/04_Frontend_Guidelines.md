# Front-end Guidelines
## Confirmexa — UI/UX Design System
**Version:** 2.0  
**Date:** 2026-02-25  
**Reference:** Student Dashboard Screenshot (Attendance Page)

---

## 1. Design Philosophy

The UI is inspired by the uploaded reference screenshot — a **minimalist, clean, professional dashboard** with the following defining characteristics:

| Principle | Implementation |
|---|---|
| **Whitespace-first** | Generous padding and margins. Content breathes. No cramped layouts. |
| **Subtle depth** | Soft shadows (`box-shadow`) instead of borders. Cards float above the background. |
| **Rounded geometry** | All containers use `border-radius: 12px–16px`. Buttons use `8px`. |
| **Muted palette** | Light greys, whites, and blacks dominate. Color is used sparingly for status indicators only. |
| **Typography-driven** | Inter font family. Clear hierarchy via size and weight — not decoration. |
| **Icon-minimal** | Clean line icons (Lucide). Never as decoration — always functional. |

---

## 2. Color System

### 2.1 Core Palette

```css
:root {
    /* ── Background ── */
    --bg-primary: #F8F9FB;           /* Page background — very light grey */
    --bg-secondary: #FFFFFF;          /* Card/panel background — pure white */
    --bg-sidebar: #FAFBFC;           /* Sidebar background — off-white */
    --bg-hover: #F0F2F5;             /* Hover states — subtle grey */
    --bg-active: #E8F5E9;            /* Active sidebar item — muted green tint */

    /* ── Text ── */
    --text-primary: #1A1D21;         /* Headings, primary content — near black */
    --text-secondary: #6B7280;       /* Descriptions, labels — medium grey */
    --text-tertiary: #9CA3AF;        /* Timestamps, placeholders — light grey */
    --text-on-dark: #FFFFFF;         /* Text on dark/colored backgrounds */

    /* ── Status Colors ── */
    --status-confirmed: #22C55E;     /* Green — Confirmed */
    --status-confirmed-bg: #DCFCE7; /* Green background tint */
    --status-pending: #F59E0B;       /* Amber — Pending */
    --status-pending-bg: #FEF3C7;   /* Amber background tint */
    --status-disputed: #EF4444;      /* Red — Disputed */
    --status-disputed-bg: #FEE2E2;  /* Red background tint */
    --status-not-sent: #94A3B8;      /* Slate — Not Sent */
    --status-not-sent-bg: #F1F5F9;  /* Slate background tint */

    /* ── Accent ── */
    --accent-primary: #2563EB;       /* Blue — primary actions, links */
    --accent-primary-hover: #1D4ED8; /* Blue hover state */
    --accent-light: #EFF6FF;         /* Blue tint for selected states */

    /* ── Borders ── */
    --border-light: #E5E7EB;        /* Subtle borders — table lines, dividers */
    --border-medium: #D1D5DB;       /* More visible borders — inputs */

    /* ── Shadows ── */
    --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.04);
    --shadow-md: 0 4px 12px rgba(0, 0, 0, 0.06);
    --shadow-lg: 0 8px 24px rgba(0, 0, 0, 0.08);
    --shadow-card: 0 2px 8px rgba(0, 0, 0, 0.05);
}
```

### 2.2 Color Usage Rules

| Element | Color | Notes |
|---|---|---|
| Page background | `--bg-primary` | The light grey canvas |
| Cards, modals, panels | `--bg-secondary` | White cards with `--shadow-card` |
| Sidebar | `--bg-sidebar` | Slightly different from page bg for separation |
| Active sidebar item | `--bg-active` | Muted green tint (matching reference) |
| Headings | `--text-primary` | Near-black, high contrast |
| Body text | `--text-secondary` | Medium grey for readability |
| Buttons (primary) | `--accent-primary` | Blue, used sparingly |
| Status: Confirmed | `--status-confirmed` on `--status-confirmed-bg` | Green tag on green tint |
| Status: Pending | `--status-pending` on `--status-pending-bg` | Amber tag on amber tint |
| Status: Disputed | `--status-disputed` on `--status-disputed-bg` | Red tag on red tint |

---

## 3. Typography

### 3.1 Font Stack

```css
:root {
    --font-primary: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    --font-mono: 'JetBrains Mono', 'Fira Code', 'Consolas', monospace;
}
```

### 3.2 Type Scale

| Token | Size | Weight | Line Height | Usage |
|---|---|---|---|---|
| `--text-display` | 28px | 700 (Bold) | 1.2 | Page titles ("Confirmation Batches") |
| `--text-heading` | 20px | 600 (Semi) | 1.3 | Section headings |
| `--text-subheading` | 16px | 600 (Semi) | 1.4 | Card titles, column headers |
| `--text-body` | 14px | 400 (Regular) | 1.5 | Default body text |
| `--text-small` | 13px | 400 (Regular) | 1.5 | Table cell content |
| `--text-caption` | 12px | 500 (Medium) | 1.4 | Status tags, badges, timestamps |
| `--text-micro` | 11px | 400 (Regular) | 1.3 | Footer text, fine print |

### 3.3 CSS Implementation

```css
.text-display  { font-size: 28px; font-weight: 700; line-height: 1.2; color: var(--text-primary); }
.text-heading  { font-size: 20px; font-weight: 600; line-height: 1.3; color: var(--text-primary); }
.text-subhead  { font-size: 16px; font-weight: 600; line-height: 1.4; color: var(--text-primary); }
.text-body     { font-size: 14px; font-weight: 400; line-height: 1.5; color: var(--text-secondary); }
.text-small    { font-size: 13px; font-weight: 400; line-height: 1.5; color: var(--text-secondary); }
.text-caption  { font-size: 12px; font-weight: 500; line-height: 1.4; color: var(--text-tertiary); }
```

---

## 4. Layout System

### 4.1 Overall Page Structure (Matching Reference Screenshot)

```
┌──────────────────────────────────────────────────────────────────┐
│                         BROWSER VIEWPORT                         │
│                                                                  │
│  ┌──────────┬────────────────────────────────────────────────┐  │
│  │          │  HEADER BAR                                    │  │
│  │          │  (Breadcrumb + Search + Notifications)         │  │
│  │          ├────────────────────────────────────────────────┤  │
│  │          │                                                │  │
│  │  SIDEBAR │  MAIN CONTENT AREA                             │  │
│  │  (Fixed) │                                                │  │
│  │          │  ┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐         │  │
│  │  240px   │  │Card 1│ │Card 2│ │Card 3│ │Card 4│         │  │
│  │          │  └──────┘ └──────┘ └──────┘ └──────┘         │  │
│  │          │                                                │  │
│  │          │  ┌────────────────────────────────────────┐    │  │
│  │          │  │                                        │    │  │
│  │          │  │         DATA TABLE                     │    │  │
│  │          │  │                                        │    │  │
│  │          │  │                                        │    │  │
│  │          │  └────────────────────────────────────────┘    │  │
│  │          │                                                │  │
│  └──────────┴────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────┘
```

### 4.2 CSS Grid Setup

```css
.app-layout {
    display: grid;
    grid-template-columns: 240px 1fr;
    grid-template-rows: 64px 1fr;
    grid-template-areas:
        "sidebar header"
        "sidebar main";
    min-height: 100vh;
    background: var(--bg-primary);
}

.sidebar  { grid-area: sidebar; }
.header   { grid-area: header; }
.main     { grid-area: main; padding: 24px 32px; overflow-y: auto; }
```

### 4.3 Spacing Scale

```css
:root {
    --space-xs: 4px;
    --space-sm: 8px;
    --space-md: 12px;
    --space-lg: 16px;
    --space-xl: 24px;
    --space-2xl: 32px;
    --space-3xl: 48px;
}
```

---

## 5. Component Specs

### 5.1 Sidebar (Reference: Left panel in screenshot)

```
┌──────────────────────┐
│  [LOGO]  Confirmexa     │  ← App logo + name
│                        │
│  ── MAIN MENU ──       │  ← Section label (text-caption, uppercase)
│                        │
│  📊  Dashboard         │  ← Icon + Label, 14px
│  📦  Conf. Batches  ←─│─── Active state (green tint bg, bold text)
│  👥  Vendor Master     │
│  📁  Evidence Vault    │
│                        │
│  ── SETTINGS ──        │
│                        │
│  ⚙️  Settings          │
│  📋  Activity Log      │
│                        │
│                        │
│  ┌──────────────────┐  │
│  │ 👤 User Name       │  │  ← Bottom-fixed user card
│  │    Organization     │  │
│  └──────────────────┘  │
└──────────────────────────┘
```

**CSS:**
```css
.sidebar {
    width: 240px;
    height: 100vh;
    position: fixed;
    left: 0;
    top: 0;
    background: var(--bg-sidebar);
    border-right: 1px solid var(--border-light);
    display: flex;
    flex-direction: column;
    padding: 20px 0;
    z-index: 100;
}

.sidebar-item {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 20px;
    margin: 2px 12px;
    border-radius: 8px;
    font-size: 14px;
    font-weight: 400;
    color: var(--text-secondary);
    cursor: pointer;
    transition: all 0.15s ease;
}

.sidebar-item:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
}

.sidebar-item.active {
    background: var(--bg-active);
    color: var(--text-primary);
    font-weight: 600;
}

.sidebar-section-label {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: var(--text-tertiary);
    padding: 20px 20px 8px;
}
```

### 5.2 Summary Cards (Reference: Attendance/Absences/Delayed cards)

```
┌───────────────────────────────────────────────────────────────────┐
│                                                                   │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐
│  │ 📧            │ │ ✅            │ │ 🔴            │ │ 🟡            │
│  │ Total Sent   │ │ Confirmed    │ │ Disputed     │ │ Pending      │
│  │              │ │              │ │              │ │              │
│  │     148      │ │      92      │ │      12      │ │      44      │
│  │              │ │   62.2%      │ │    8.1%      │ │   29.7%      │
│  └──────────────┘ └──────────────┘ └──────────────┘ └──────────────┘
│                                                                   │
└───────────────────────────────────────────────────────────────────┘
```

**CSS:**
```css
.summary-cards {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 20px;
    margin-bottom: 32px;
}

.summary-card {
    background: var(--bg-secondary);
    border-radius: 14px;
    padding: 24px;
    box-shadow: var(--shadow-card);
    transition: transform 0.2s ease, box-shadow 0.2s ease;
}

.summary-card:hover {
    transform: translateY(-2px);
    box-shadow: var(--shadow-md);
}

.summary-card__icon {
    width: 40px;
    height: 40px;
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 16px;
}

.summary-card__icon--sent     { background: var(--accent-light); color: var(--accent-primary); }
.summary-card__icon--confirmed { background: var(--status-confirmed-bg); color: var(--status-confirmed); }
.summary-card__icon--disputed  { background: var(--status-disputed-bg); color: var(--status-disputed); }
.summary-card__icon--pending   { background: var(--status-pending-bg); color: var(--status-pending); }

.summary-card__label {
    font-size: 13px;
    font-weight: 500;
    color: var(--text-secondary);
    margin-bottom: 8px;
}

.summary-card__value {
    font-size: 32px;
    font-weight: 700;
    color: var(--text-primary);
    line-height: 1;
}

.summary-card__percentage {
    font-size: 12px;
    font-weight: 500;
    color: var(--text-tertiary);
    margin-top: 4px;
}
```

### 5.3 Data Table (Reference: Student list with status indicators)

```
┌────────────────────────────────────────────────────────────────────────┐
│  ┌─────┬──────────────┬───────────────┬───────────┬──────────┬──────┐│
│  │  #  │ Party Name   │ Email         │ Balance   │ Status   │Action││
│  ├─────┼──────────────┼───────────────┼───────────┼──────────┼──────┤│
│  │  1  │ ABC Corp     │ abc@corp.in   │ ₹5,00,000 │🟢 Conf.  │ 📄   ││
│  │  2  │ XYZ Ltd      │ xyz@ltd.com   │ ₹3,25,000 │🟡 Pend.  │ 🔁   ││
│  │  3  │ PQR Inc      │ pqr@inc.co    │ ₹1,50,000 │🔴 Disp.  │ 📄   ││
│  │  4  │ DEF Company  │ def@co.in     │ ₹2,10,000 │🟡 Pend.  │ 🔁   ││
│  │  5  │ GHI Traders  │ ghi@trade.com │ ₹80,000   │ ⬜ N/S   │ ▶️   ││
│  └─────┴──────────────┴───────────────┴───────────┴──────────┴──────┘│
└────────────────────────────────────────────────────────────────────────┘
```

**CSS:**
```css
.data-table {
    width: 100%;
    background: var(--bg-secondary);
    border-radius: 14px;
    box-shadow: var(--shadow-card);
    overflow: hidden;
}

.data-table table {
    width: 100%;
    border-collapse: collapse;
}

.data-table thead th {
    font-size: 12px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: var(--text-tertiary);
    padding: 14px 16px;
    text-align: left;
    border-bottom: 1px solid var(--border-light);
    background: var(--bg-secondary);
    position: sticky;
    top: 0;
}

.data-table tbody td {
    font-size: 14px;
    color: var(--text-primary);
    padding: 14px 16px;
    border-bottom: 1px solid var(--border-light);
}

.data-table tbody tr:hover {
    background: var(--bg-hover);
}

.data-table tbody tr:last-child td {
    border-bottom: none;
}
```

### 5.4 Status Tags

```css
.status-tag {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 12px;
    border-radius: 20px;
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
}

.status-tag--confirmed {
    background: var(--status-confirmed-bg);
    color: #15803D;
}

.status-tag--pending {
    background: var(--status-pending-bg);
    color: #B45309;
}

.status-tag--disputed {
    background: var(--status-disputed-bg);
    color: #DC2626;
}

.status-tag--not-sent {
    background: var(--status-not-sent-bg);
    color: #64748B;
}

/* Status dot indicator (matching reference screenshot) */
.status-tag::before {
    content: '';
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: currentColor;
}
```

### 5.5 Buttons

```css
/* Primary Action Button */
.btn-primary {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 10px 20px;
    border-radius: 8px;
    font-size: 14px;
    font-weight: 500;
    background: var(--accent-primary);
    color: var(--text-on-dark);
    border: none;
    cursor: pointer;
    transition: background 0.15s ease, transform 0.1s ease;
}

.btn-primary:hover {
    background: var(--accent-primary-hover);
    transform: translateY(-1px);
}

.btn-primary:active {
    transform: translateY(0);
}

/* Secondary / Ghost Button */
.btn-secondary {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 10px 20px;
    border-radius: 8px;
    font-size: 14px;
    font-weight: 500;
    background: transparent;
    color: var(--text-secondary);
    border: 1px solid var(--border-medium);
    cursor: pointer;
    transition: all 0.15s ease;
}

.btn-secondary:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
    border-color: var(--text-tertiary);
}

/* Icon Button (for table actions) */
.btn-icon {
    width: 36px;
    height: 36px;
    border-radius: 8px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: transparent;
    border: none;
    color: var(--text-tertiary);
    cursor: pointer;
    transition: all 0.15s ease;
}

.btn-icon:hover {
    background: var(--bg-hover);
    color: var(--accent-primary);
}
```

### 5.6 Input Fields

```css
.input-field {
    width: 100%;
    padding: 10px 14px;
    border: 1px solid var(--border-medium);
    border-radius: 8px;
    font-size: 14px;
    font-family: var(--font-primary);
    color: var(--text-primary);
    background: var(--bg-secondary);
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.input-field::placeholder {
    color: var(--text-tertiary);
}

.input-field:focus {
    outline: none;
    border-color: var(--accent-primary);
    box-shadow: 0 0 0 3px var(--accent-light);
}

.input-label {
    display: block;
    font-size: 13px;
    font-weight: 500;
    color: var(--text-secondary);
    margin-bottom: 6px;
}
```

### 5.7 Modals / Dialogs

```css
.modal-overlay {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.4);
    backdrop-filter: blur(4px);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1000;
    animation: fadeIn 0.2s ease;
}

.modal-content {
    background: var(--bg-secondary);
    border-radius: 16px;
    box-shadow: var(--shadow-lg);
    width: 90%;
    max-width: 560px;
    max-height: 85vh;
    overflow-y: auto;
    animation: slideUp 0.25s ease;
}

.modal-header {
    padding: 24px 24px 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
}

.modal-body {
    padding: 20px 24px;
}

.modal-footer {
    padding: 0 24px 24px;
    display: flex;
    justify-content: flex-end;
    gap: 12px;
}

@keyframes fadeIn {
    from { opacity: 0; }
    to { opacity: 1; }
}

@keyframes slideUp {
    from { opacity: 0; transform: translateY(20px); }
    to { opacity: 1; transform: translateY(0); }
}
```

### 5.8 Toast Notifications

```css
.toast-container {
    position: fixed;
    top: 24px;
    right: 24px;
    z-index: 2000;
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.toast {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 14px 20px;
    border-radius: 10px;
    background: var(--bg-secondary);
    box-shadow: var(--shadow-lg);
    font-size: 14px;
    color: var(--text-primary);
    animation: toastSlideIn 0.3s ease;
    min-width: 320px;
}

.toast--success { border-left: 4px solid var(--status-confirmed); }
.toast--error   { border-left: 4px solid var(--status-disputed); }
.toast--warning { border-left: 4px solid var(--status-pending); }
.toast--info    { border-left: 4px solid var(--accent-primary); }

@keyframes toastSlideIn {
    from { opacity: 0; transform: translateX(100px); }
    to { opacity: 1; transform: translateX(0); }
}
```

---

## 6. Component Hierarchy (JavaScript Modules)

```
app.js (Entry Point)
│
├── Router
│   ├── /dashboard    → dashboard.js
│   ├── /batches      → batches.js
│   ├── /batches/:id  → batches.js (detail view)
│   ├── /vendors      → vendors.js
│   ├── /evidence     → evidence.js
│   └── /settings     → settings.js
│
├── Shared Components (components.js)
│   ├── renderSidebar()
│   ├── renderHeader()
│   ├── renderSummaryCards(data)
│   ├── renderDataTable(columns, rows, actions)
│   ├── renderStatusTag(status)
│   ├── renderModal({ title, content, actions })
│   ├── renderToast(type, message)
│   ├── renderProgressBar(current, total)
│   ├── renderEmptyState(icon, message)
│   └── renderFileUploader(onUpload)
│
└── API Client (api.js)
    ├── api.batches.list()
    ├── api.batches.create(data)
    ├── api.batches.get(id)
    ├── api.batches.send(id)
    ├── api.parties.list(batchId)
    ├── api.parties.update(id, data)
    ├── api.settings.get()
    ├── api.settings.save(data)
    ├── api.settings.testConnection()
    ├── api.listener.status()
    ├── api.listener.start()
    ├── api.listener.stop()
    ├── api.evidence.tree(path)
    └── api.evidence.download(path)
```

---

## 7. Responsive Behavior

Although this is primarily a desktop tool, the layout should handle varying window sizes gracefully:

| Breakpoint | Sidebar | Cards | Table |
|---|---|---|---|
| > 1280px | Full sidebar (240px) | 4 columns | Full table |
| 960–1280px | Full sidebar (240px) | 2 columns | Horizontal scroll |
| 768–960px | Collapsed sidebar (icons only, 64px) | 2 columns | Horizontal scroll |
| < 768px | Hidden sidebar (hamburger toggle) | 1 column | Horizontal scroll |

---

## 8. Animation & Micro-interaction Guidelines

| Interaction | Animation | Duration | Easing |
|---|---|---|---|
| Card hover | `translateY(-2px)` + shadow increase | 200ms | `ease` |
| Button hover | Background color shift | 150ms | `ease` |
| Sidebar item hover | Background tint | 150ms | `ease` |
| Modal open | Background fade + content slide up | 250ms | `ease` |
| Toast appear | Slide in from right | 300ms | `ease` |
| Toast dismiss | Fade out + slide right | 200ms | `ease` |
| Progress bar fill | Width transition | 400ms | `ease-in-out` |
| Status tag pulse | Subtle scale pulse on status change | 300ms | `ease` |
| Page transition | Opacity fade | 150ms | `ease` |

### CSS Transition Baseline
```css
* {
    /* Avoid applying transitions to ALL properties universally.
       Apply transitions on specific components as listed above. */
}

/* Safe universal transition for interactive elements */
button, a, .sidebar-item, .data-table tbody tr {
    transition: background-color 0.15s ease, color 0.15s ease;
}
```

---

## 9. Accessibility Guidelines

| Requirement | Implementation |
|---|---|
| **Keyboard navigation** | All interactive elements focusable via Tab. Enter/Space activate. Esc closes modals. |
| **Focus indicators** | Visible focus ring (blue outline) on all focusable elements. Never remove `:focus-visible`. |
| **Color contrast** | All text meets WCAG AA (4.5:1 ratio minimum). Status tags use text + dot, not color alone. |
| **Screen reader** | Use semantic HTML (`<nav>`, `<main>`, `<table>`). ARIA labels on icon-only buttons. |
| **Loading states** | All async operations show loading indicators. Disabled buttons during processing. |

---

## 10. Iconography (Lucide Icons — Bundled Locally)

| Use Case | Icon Name | Context |
|---|---|---|
| Dashboard | `layout-dashboard` | Sidebar navigation |
| Batches | `package` | Sidebar navigation |
| Vendors | `users` | Sidebar navigation |
| Evidence | `folder-archive` | Sidebar navigation |
| Settings | `settings` | Sidebar navigation |
| Activity Log | `scroll-text` | Sidebar navigation |
| Send | `send` | Send email button |
| Download | `download` | Download PDF |
| Upload | `upload` | Upload Excel |
| Search | `search` | Search bar |
| Filter | `filter` | Filter controls |
| Refresh | `refresh-cw` | Refresh / resend |
| View | `eye` | View document |
| Edit | `pencil` | Edit party |
| Delete | `trash-2` | Delete item |
| Check | `check-circle` | Success / confirmed |
| Warning | `alert-triangle` | Warning state |
| Error | `x-circle` | Error / disputed |
| Clock | `clock` | Pending state |
| Mail | `mail` | Email related |
| Paperclip | `paperclip` | Attachment |
| Bell | `bell` | Notifications/reminders |
