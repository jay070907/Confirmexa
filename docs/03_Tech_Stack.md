# Tech Stack Document
## Confirmexa — Architecture & Technology Recommendations
**Version:** 2.0  
**Date:** 2026-02-25  

---

## 1. Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                        USER'S BROWSER                               │
│                  (localhost:5000 — Single Page App)                  │
│                                                                     │
│   ┌─────────────┐  ┌──────────────┐  ┌───────────────────────────┐ │
│   │  Dashboard   │  │  Batch Mgmt  │  │  Audit Evidence Vault    │ │
│   │  (Summary    │  │  (Table View,│  │  (File Browser, PDF      │ │
│   │  Cards, KPIs)│  │  Send, Track)│  │   Viewer)                │ │
│   └──────┬───────┘  └──────┬───────┘  └────────────┬─────────────┘ │
│          │                 │                        │               │
│          └─────────────────┼────────────────────────┘               │
│                            │ REST API (JSON)                        │
└────────────────────────────┼────────────────────────────────────────┘
                             │
┌────────────────────────────┼────────────────────────────────────────┐
│                     PYTHON BACKEND                                  │
│                    (Flask + Waitress)                                │
│                            │                                        │
│   ┌────────────────────────┼────────────────────────────────────┐   │
│   │               REST API LAYER (Flask)                        │   │
│   │  /api/batches  /api/parties  /api/settings  /api/listener  │   │
│   └────────────────────────┼────────────────────────────────────┘   │
│                            │                                        │
│   ┌──────────┐  ┌──────────┼──────────┐  ┌──────────────────────┐  │
│   │  EMAIL   │  │   CORE   │ ENGINE   │  │   FILE MANAGEMENT   │  │
│   │  ENGINE  │  │          │          │  │                      │  │
│   │          │  │ ┌────────▼───────┐  │  │  • PDF Generator     │  │
│   │ • SMTP   │  │ │  Business      │  │  │  • PDF Scraper       │  │
│   │   Sender │  │ │  Logic Layer   │  │  │  • Evidence Filer    │  │
│   │ • IMAP   │  │ └────────┬───────┘  │  │  • Excel Parser      │  │
│   │   Listener│  │          │          │  │                      │  │
│   │ • Rate   │  │ ┌────────▼───────┐  │  │                      │  │
│   │   Limiter│  │ │  Data Access   │  │  │                      │  │
│   │          │  │ │  Layer (DAL)   │  │  │                      │  │
│   └──────────┘  │ └────────┬───────┘  │  └──────────────────────┘  │
│                 └──────────┼──────────┘                             │
│                            │                                        │
│   ┌────────────────────────▼────────────────────────────────────┐   │
│   │                   SQLite DATABASE                           │   │
│   │            (balance_confirmation.db)                        │   │
│   └─────────────────────────────────────────────────────────────┘   │
│                                                                     │
│   ┌─────────────────────────────────────────────────────────────┐   │
│   │              LOCAL FILESYSTEM                               │   │
│   │    D:\Evidence\{Client}\{Batch}\{Status}\*.pdf              │   │
│   └─────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 2. Technology Decisions Matrix

### 2.1 Backend — Python 3.10+

| Component | Library | Version | Justification |
|---|---|---|---|
| **Web Framework** | `Flask` | 3.0+ | Lightweight, well-documented, perfect for single-user local tools. No need for Django's overhead. |
| **Production Server** | `waitress` | 3.0+ | Pure-Python WSGI server. No Unix dependencies (unlike Gunicorn). Works natively on Windows. |
| **SMTP (Sending)** | `smtplib` (stdlib) | Built-in | Python standard library. Direct SMTP/TLS support. No external dependency needed. |
| **MIME Email** | `email.mime` (stdlib) | Built-in | Standard library for constructing multipart MIME emails with attachments. |
| **IMAP (Receiving)** | `imaplib` (stdlib) | Built-in | Standard library for IMAP4 with SSL. Reliable for Gmail IMAP polling. |
| **Email Parsing** | `email` (stdlib) | Built-in | Parse email headers, body, and extract attachments from raw email data. |
| **Excel Parsing** | `openpyxl` | 3.1+ | Read/write `.xlsx` files. Pure Python, no system dependencies. Industry standard. |
| **Excel Export** | `openpyxl` | 3.1+ | Same library for reading and writing. Generate styled summary reports. |
| **PDF Generation** | `reportlab` | 4.0+ | Industry-standard PDF generation in Python. Creates fillable forms, supports custom fonts, logos, and watermarks. |
| **PDF Reading/Merging** | `PyPDF2` | 3.0+ | Read existing PDFs, extract form data, merge documents. Lightweight and well-maintained. |
| **PDF Template Overlay** | `pdfrw` | 0.4+ | Overlay data onto existing PDF templates. Works well with reportlab for hybrid approaches. |
| **Database** | `sqlite3` (stdlib) | Built-in | Zero-config, serverless, single-file database. Perfect for local desktop tools. |
| **Encryption** | `cryptography` | 42.0+ | Fernet symmetric encryption for credential storage. Well-audited, industry-standard. |
| **Scheduling** | `APScheduler` | 3.10+ | Schedule periodic IMAP polling and reminder checks. In-process scheduler, no external service needed. |
| **Logging** | `logging` (stdlib) | Built-in | Structured logging with file rotation. |
| **CORS** | `flask-cors` | 4.0+ | Enable cross-origin requests for local frontend-backend communication. |

### 2.2 Frontend — Vanilla JavaScript + CSS

| Component | Technology | Justification |
|---|---|---|
| **Language** | Vanilla JavaScript (ES6+) | No framework overhead. Simple SPA with fetch API. Easy to maintain and extend. |
| **Styling** | Vanilla CSS3 | Full control over the design system. Matches the reference screenshot aesthetic precisely. |
| **Icons** | Lucide Icons (CDN-free, bundled SVGs) | Clean, modern icon set. Bundled locally — no external CDN calls. |
| **Font** | Inter (self-hosted `.woff2`) | Matches the clean, modern aesthetic of the reference UI. Hosted locally for offline use. |
| **Charts** | Chart.js (bundled) | Lightweight charting for batch analytics. Single file, no dependencies. |
| **PDF Viewer** | PDF.js (Mozilla, bundled) | Embedded PDF viewing in the Evidence Vault. No external service. Open source. |
| **File Upload** | Native HTML5 Drag & Drop | No library needed. Clean native implementation with progress feedback. |
| **Notifications** | Custom toast system | Lightweight, CSS-animated toast notifications. No library needed. |

### 2.3 Build & Deployment

| Component | Technology | Justification |
|---|---|---|
| **Package Manager** | `pip` + `requirements.txt` | Standard Python dependency management. |
| **Virtual Environment** | `venv` | Isolated Python environment. Ships with Python. |
| **Bundling** | None (development) / PyInstaller (distribution) | For development: run directly. For distribution: single `.exe` via PyInstaller. |
| **Version Control** | Git | Standard. `.gitignore` excludes `config.enc`, `*.db`, `Evidence/`. |

---

## 3. Dependency Inventory

### 3.1 `requirements.txt` (Complete)

```
# Web Framework
Flask==3.1.0
flask-cors==5.0.0
waitress==3.0.2

# Excel Processing
openpyxl==3.1.5

# PDF Generation & Processing
reportlab==4.2.5
PyPDF2==3.0.1
pdfrw==0.4

# Encryption
cryptography==42.0.8

# Scheduling
APScheduler==3.10.4

# Utility
python-dateutil==2.9.0
```

### 3.2 Dependency Count
- **Total Python packages:** 10 (+ their sub-dependencies)
- **Standard library modules used:** `smtplib`, `imaplib`, `email`, `sqlite3`, `logging`, `os`, `json`, `threading`, `uuid`, `datetime`, `pathlib`
- **Frontend packages:** 0 (all vanilla + bundled assets)
- **External API calls:** 0 (Gmail SMTP/IMAP only)

---

## 4. Communication Protocols

### 4.1 Frontend ↔ Backend (REST API)

```
Protocol: HTTP (localhost only)
Port: 5000
Format: JSON
Authentication: None needed (localhost, single-user)

API Design Pattern: RESTful with consistent response envelope

Response Format:
{
    "success": true/false,
    "data": { ... },
    "error": "message if failed",
    "timestamp": "ISO 8601"
}
```

### 4.2 Backend ↔ Gmail (SMTP)

```
Protocol: SMTP over TLS (STARTTLS)
Host: smtp.gmail.com
Port: 587
Authentication: Email + App Password
Encryption: TLS 1.2+
```

### 4.3 Backend ↔ Gmail (IMAP)

```
Protocol: IMAP4 over SSL
Host: imap.gmail.com
Port: 993
Authentication: Email + App Password
Encryption: SSL/TLS
```

### 4.4 Backend ↔ Database

```
Protocol: In-process (no network)
Database: SQLite3
File: ./data/balance_confirmation.db
Mode: WAL (Write-Ahead Logging) for concurrent read/write
```

---

## 5. Project Directory Structure

```
Balance_Confirmation_Tool/
│
├── docs/                          # Planning documents (you are here)
│   ├── 01_PRD.md
│   ├── 02_App_Flow.md
│   ├── 03_Tech_Stack.md
│   ├── 04_Frontend_Guidelines.md
│   ├── 05_Backend_Schema.md
│   └── 06_Implementation_Plan.md
│
├── backend/                       # Python Flask backend
│   ├── app.py                     # Flask app factory, routes
│   ├── config.py                  # Configuration management
│   ├── database.py                # SQLite connection, migrations
│   ├── models.py                  # Data models (ORM-like wrappers)
│   │
│   ├── services/                  # Business logic services
│   │   ├── __init__.py
│   │   ├── email_sender.py        # SMTP sending engine
│   │   ├── email_listener.py      # IMAP polling engine
│   │   ├── pdf_generator.py       # Fillable PDF generation
│   │   ├── pdf_scraper.py         # Attachment downloader & filer
│   │   ├── excel_parser.py        # Trial Balance parser
│   │   ├── reminder_engine.py     # Automated reminder logic
│   │   ├── encryption.py          # Fernet credential encryption
│   │   └── evidence_manager.py    # Audit folder management
│   │
│   ├── routes/                    # API route handlers
│   │   ├── __init__.py
│   │   ├── batch_routes.py        # /api/batches/*
│   │   ├── party_routes.py        # /api/parties/*
│   │   ├── settings_routes.py     # /api/settings/*
│   │   ├── listener_routes.py     # /api/listener/*
│   │   └── evidence_routes.py     # /api/evidence/*
│   │
│   ├── templates/                 # Email & PDF templates
│   │   ├── email_confirmation.html
│   │   ├── email_reminder_l1.html
│   │   ├── email_reminder_l2.html
│   │   ├── email_reminder_l3.html
│   │   └── pdf_confirmation_template.pdf
│   │
│   └── data/                      # Runtime data (gitignored)
│       ├── balance_confirmation.db
│       └── config.enc
│
├── frontend/                      # Static frontend
│   ├── index.html                 # Entry point (SPA shell)
│   ├── css/
│   │   ├── main.css               # Design system & global styles
│   │   ├── sidebar.css            # Sidebar component styles
│   │   ├── cards.css              # Summary card styles
│   │   ├── table.css              # Data table styles
│   │   ├── modals.css             # Modal/dialog styles
│   │   └── utilities.css          # Utility classes
│   ├── js/
│   │   ├── app.js                 # App initialization, router
│   │   ├── api.js                 # API client (fetch wrapper)
│   │   ├── dashboard.js           # Dashboard view logic
│   │   ├── batches.js             # Batch management view
│   │   ├── vendors.js             # Vendor master view
│   │   ├── evidence.js            # Evidence vault view
│   │   ├── settings.js            # Settings view
│   │   └── components.js          # Reusable UI components
│   └── assets/
│       ├── fonts/
│       │   └── Inter-*.woff2      # Self-hosted Inter font
│       ├── icons/                 # Bundled Lucide SVG icons
│       └── images/
│           └── logo-placeholder.png
│
├── requirements.txt               # Python dependencies
├── run.py                         # Entry point: starts server
├── README.md                      # Setup & usage instructions
└── .gitignore                     # Ignore db, config, evidence
```

---

## 6. Security Architecture

### 6.1 Credential Storage

```
┌──────────────────────────────────────────────────┐
│ USER enters Gmail credentials in Settings        │
│                    │                              │
│                    ▼                              │
│ ┌──────────────────────────────────────────────┐ │
│ │  Fernet Key Generation                       │ │
│ │  1. Generate key from machine-specific seed  │ │
│ │  2. Store key in OS keyring (if available)   │ │
│ │     or derive from machine UUID              │ │
│ └──────────────────────┬───────────────────────┘ │
│                        ▼                         │
│ ┌──────────────────────────────────────────────┐ │
│ │  Encrypt credentials                         │ │
│ │  {                                           │ │
│ │    "email": "encrypted_blob",                │ │
│ │    "app_password": "encrypted_blob",         │ │
│ │    "smtp_host": "smtp.gmail.com",            │ │
│ │    "smtp_port": 587,                         │ │
│ │    "imap_host": "imap.gmail.com",            │ │
│ │    "imap_port": 993                          │ │
│ │  }                                           │ │
│ │  → Save to ./data/config.enc                 │ │
│ └──────────────────────────────────────────────┘ │
│                                                  │
│  AT RUNTIME:                                     │
│  • Credentials decrypted only in-memory          │
│  • Never logged, never printed                   │
│  • Connection objects destroyed after use         │
│  • App Password never stored in plaintext        │
└──────────────────────────────────────────────────┘
```

### 6.2 Data Flow Security

| Data Point | At Rest | In Transit |
|---|---|---|
| Gmail App Password | Fernet-encrypted in `config.enc` | TLS 1.2+ (SMTP/IMAP) |
| Party email addresses | SQLite DB (local filesystem) | Localhost only (HTTP) |
| Financial balances | SQLite DB (local filesystem) | Localhost only (HTTP) |
| PDF documents | Local filesystem | Gmail TLS (as attachments) |
| Database file | Local filesystem, no external access | N/A |

### 6.3 Security Boundaries

```
✅ ALLOWED:
  • localhost HTTP (frontend ↔ backend)
  • Gmail SMTP/TLS (outbound emails)
  • Gmail IMAP/SSL (inbound email polling)
  • Local filesystem read/write

❌ BLOCKED:
  • No external API calls
  • No cloud storage
  • No analytics/telemetry
  • No third-party CDN resources
  • No remote database connections
  • No automatic updates (manual only)
```

---

## 7. Performance Specifications

| Metric | Target | Notes |
|---|---|---|
| Excel parse (500 rows) | < 3 seconds | `openpyxl` read-only mode |
| PDF generation (1 file) | < 1 second | `reportlab` in-memory generation |
| PDF batch (500 files) | < 5 minutes | Parallel generation with `ThreadPoolExecutor` |
| Email send (1 email) | < 5 seconds | Including SMTP handshake reuse |
| Email batch (500 emails) | < 45 minutes | With 3-second delay between sends |
| IMAP poll cycle | < 30 seconds | Fetch headers only, download attachments on match |
| Dashboard load | < 2 seconds | JSON API response < 200ms for 500 parties |
| SQLite query (500 records) | < 50ms | With proper indexing |

---

## 8. Scalability Notes

This tool is designed for **single-user, local operation**. The architecture choices reflect this:

| Decision | Reason |
|---|---|
| SQLite (not PostgreSQL) | Zero config, no server process, <500 concurrent users = SQLite is fine |
| Flask (not Django/FastAPI) | Minimal overhead, synchronous is fine for single-user |
| Waitress (not Gunicorn) | Windows-native, pure Python |
| Vanilla JS (not React) | < 10 views, no complex state management needed |
| No Redis/Celery | APScheduler handles background tasks in-process |

If the tool needs to scale to multi-user in v2.0, the migration path would be:
- SQLite → PostgreSQL
- Flask → FastAPI (async)
- Waitress → Uvicorn
- APScheduler → Celery + Redis
- Auth: Add JWT-based authentication
