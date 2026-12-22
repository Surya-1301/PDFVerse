# PDFVerse

[![GitHub release](https://img.shields.io/github/v/release/Surya-1301/PDFVerse)](https://github.com/Surya-1301/PDFVerse/releases)
[![Live site](https://img.shields.io/website?url=https%3A%2F%2Fpdfverse.site&label=live%20site)](https://pdfverse.site)
[![Android app](https://img.shields.io/badge/Android-APK_download-3DDC84?logo=android&logoColor=white)](https://downloadpdfverse.dpdns.org)
[![License](https://img.shields.io/github/license/Surya-1301/PDFVerse)](LICENSE)

![PDFVerse Home](public/og.png)

**Free online PDF editor & 46-tool PDF suite — edit, organize, convert, compress, protect, sign, OCR, summarize, translate, smart rename, and chat with PDFs right in your browser.**

No sign-up. No watermarks on output. Most tools run 100% locally on your device, so your documents never leave your computer.

<div align="center">

| 🌐 Live site | 📱 Android app |
|---|---|
| [pdfverse.site](https://pdfverse.site) | [downloadpdfverse.dpdns.org](https://downloadpdfverse.dpdns.org) |

</div>

---

## Design & UX — Apple Fluid UI

PDFVerse is crafted with an **Apple Fluid UI** design system:

- **Liquid Glass Surfaces**: Frosted translucent panels (`backdrop-filter: blur(...) saturate(...)`), hairline specular borders, and layered ambient depth.
- **Adaptive Themes**: Seamless **Dark** (Obsidian) and **Light** (Frosted Canvas) modes with **5 selectable accent themes** (`Violet`, `Sky`, `Emerald`, `Amber`, `Rose`).
- **Spotlight Tool Search**: Instant keyboard-accessible tool search modal via `⌘K` / `Ctrl+K`.
- **Fluid Motion**: Spring-curve hover/press interactions and reduced-motion support (`prefers-reduced-motion`).
- **Responsive Layout**: Equal-height tool & result panels on desktop, compact mobile tool cards, and a native-aware footer that automatically hides web-only download links inside the Android APK.

---

## Android App

![PDFVerse Download](public/screenshots/app.png)

PDFVerse is also available as a native Android app — all 46 tools wrapped with **Capacitor 8**.

📥 **Download:** https://downloadpdfverse.dpdns.org

- Free forever, no account needed
- Most tools work fully offline on your device
- Built-in update checker notifies you when a new APK release is available
- Every release ships as `Pdfverse-v<version>.apk` with a matching `.sha256` checksum
- Signed release APK builds supported via GitHub Secrets (`ANDROID_KEYSTORE_*`)
- New releases are published on the [GitHub releases page](https://github.com/Surya-1301/PDFVerse/releases) — the download page always points to the latest APK

> Because the app is distributed outside the Play Store, Android may show a standard sideload warning when installing the APK directly.

---

## Features (46 Tools)

Every tool has its own dedicated page with step-by-step instructions, FAQs, and related tools.

### Organize PDF

<div align="center">

| Tool | What it does |
|---|---|
| Merge PDF | Combine multiple PDF documents into a single unified file in your chosen order |
| Split PDF | Split a PDF by custom page ranges, individual pages, or every N pages |
| Remove pages | Delete unwanted or blank pages from any PDF document |
| Extract pages | Pull selected pages out into a brand-new standalone PDF file |
| Organize PDF | Reorder, rearrange, and preview PDF pages via drag & drop |
| Add Pages to PDF | Insert pages from another PDF into an existing document at any position |
| Compare PDF | Page-by-page text & visual diff with downloadable comparison report |
| OCR PDF | Turn scanned PDFs into searchable documents with on-device OCR |
| Rotate PDF | Rotate all or selected pages by 90°, 180°, or 270° |
| Add page numbers | Stamp customizable page numbers with position, format, and start number |

</div>

### Edit PDF

| Tool | What it does |
|---|---|
| PDF Editor | Full interactive editor: edit existing PDF text (with embedded font & Google Fonts matching), add text, images, signatures, highlights, whiteout, freehand draw, shapes, clickable links, undo/redo (`Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`), duplicate (`Ctrl+D`), and page management |
| Chat with PDF | AI-powered RAG document Q&A, summarization, and key-detail extraction |
| Summarize PDF | One-click AI summary, key takeaways, action items, or interactive study flashcards |
| Translate PDF | Page-by-page AI translation with side-by-side preview and translated PDF / `.txt` export |
| Smart Rename PDF | Auto-extract title, author, subject, keywords, and clean filenames with AI |
| Compress PDF | Reduce file size with quality control |
| Add watermark | Text watermarks with opacity & rotation |
| Image watermark | Logo watermarks (PNG transparency supported) |
| Crop PDF | Trim page margins by percentage |
| PDF Forms | Fill form fields, optionally flatten |
| Header & Footer | Headers, footers, dates, filenames, page numbers |
| Sign PDF | Type, draw, or upload a signature |
| Repair PDF | Rebuild damaged/corrupted PDFs |
| Metadata Editor | Edit or strip title, author, keywords |
| Batch Compress · Batch Watermark · Batch Header & Footer · Batch Repair | Apply one operation to many files and download a ZIP |

### Convert to PDF

`JPG to PDF` · `Word to PDF` · `PowerPoint to PDF` · `Excel to PDF` · `HTML to PDF`

### Convert from PDF

`PDF to JPG` · `PDF to Word` · `PDF to Text` · `PDF to PowerPoint` · `PDF to Excel`

### PDF Security

`Protect PDF` (password encryption) · `Unlock PDF` · `Redact PDF` (permanent) · `Batch Protect` · `Batch Unlock`

---

## Screenshots

### Home

![PDFVerse home page](public/screenshots/home.png)

### Tool page

![ PDF tool page](public/screenshots/tool-page.png)
---
![ PDF tool page](public/screenshots/tool--page.png)

### PDF Editor

![PDF Editor](public/screenshots/pdf-editor.png)
---
![PDF Editor](public/screenshots/pdf--editor.png)

---

## How It Works

**Browser-first architecture.** The vast majority of tools run 100% client-side with `pdf-lib`, `pdfjs-dist`, and `tesseract.js` — files never leave your device.

**Server-side conversions & AI.** Heavy Office/HTML conversions and **Chat with PDF (RAG)** run on the PDFVerse API (`pdf-backend/` or same-origin `/api/chat-pdf/*` fallback):

- Word / Excel / PowerPoint / HTML → PDF
- PDF → JPG / Word / Excel / PowerPoint
- Chat with PDF (Gemini embeddings + grounded Q&A)

Files sent for server processing are transmitted over HTTPS and temporary copies are automatically deleted afterward (see `/privacy`).

---

## Tech Stack

### Frontend

- **TanStack Start** (React 19, file-based routing) + **Vite 8**
- **TypeScript** · **Tailwind CSS 4**
- `pdf-lib` / `@cantoo/pdf-lib`, `@pdf-lib/fontkit` — PDF creation & modification
- `pdfjs-dist` — Canvas rendering & text layer extraction
- `tesseract.js` — On-device OCR
- `docx`, `jszip`, `lucide-react`
- **Capacitor 8** — Native Android wrapper

### Backend (`pdf-backend/`)

Deployed separately on Render (Docker).

- **Node.js + Express + Multer** — API & file intake
- **Python** — PyMuPDF, pdf2docx, pikepdf, Pillow, python-pptx, OpenCV — heavy conversions
- **Gemini RAG** — Embeddings & grounded Q&A for Chat with PDF

---

## Project Structure

```txt
PDFVerse/
├─ src/
│  ├─ routes/                  # File-based routes (TanStack Router)
│  │  ├─ __root.tsx            # Root layout, error & 404 boundaries
│  │  ├─ index.tsx             # Home + segmented category filter & tool grid
│  │  ├─ pdf.$slug.tsx         # Per-tool pages
│  │  ├─ pdf-editor.tsx        # Full PDF editor route
│  │  ├─ api.chat-pdf.*.ts     # Same-origin Chat-with-PDF RAG API routes
│  │  ├─ blog*.tsx             # Blog index & article routes
│  │  └─ privacy|terms|contact|report-abuse.tsx
│  ├─ components/
│  │  ├─ tools/                # ToolRunner, ToolFAQ, ChatWithPdf, ComparePdf, RelatedTools
│  │  ├─ editor/               # PdfEditor, SignaturePad
│  │  ├─ site/                 # Header, Footer, ToolSearchModal, HowToUse, Container
│  │  └─ theme/                # ThemeProvider, ThemeSwitcher
│  ├─ lib/
│  │  ├─ pdf/                  # toolkit, textlayer, export, tools, types
│  │  ├─ pdfTools.ts           # Catalog of all 46 tools
│  │  ├─ pdfEditorLaunch.ts    # Landing-to-editor file handoff
│  │  ├─ native.ts             # Capacitor native helpers
│  │  └─ toolFaqs.ts           # Per-tool FAQ content
│  ├─ router.tsx / client.tsx / start.ts / server.ts
│  └─ styles.css               # Apple Fluid UI tokens, Liquid Glass & themes
├─ pdf-backend/                # Conversion & RAG API (Node + Python, Docker)
│  ├─ server.js
│  ├─ requirements.txt
│  └─ Dockerfile
├─ android/                    # Capacitor Android project
├─ public/                     # sitemap.xml, robots.txt, PWA manifest, pdf.js worker
├─ index.html
├─ vite.config.ts
├─ wrangler.json               # Cloudflare Pages config
└─ package.json
```

---

## Getting Started

### Prerequisites

- Node.js 18+ and npm

### 1. Clone the repository

```bash
git clone https://github.com/Surya-1301/PDFVerse.git
cd PDFVerse
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment

Create a `.env.local` (or `.env`) file in the project root:

```env
VITE_PDF_API_BASE_URL=http://localhost:4000
```

> For production, set `VITE_PDF_API_BASE_URL` to your deployed backend URL.

### 4. Run the dev servers

Start the frontend:

```bash
npm run dev
```

Open http://localhost:5173

To run the local PDF & RAG backend on port `4000`:

```bash
cd pdf-backend
npm install
npm start
```

---

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `VITE_PDF_API_BASE_URL` | Yes | Base URL of the PDF conversion & Chat-with-PDF API (e.g. `http://localhost:4000` locally or Render URL in production) |
| `GEMINI_API_KEY` | Backend | Required in `pdf-backend/.env` (or server environment) for Chat with PDF RAG |

---

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the Vite dev server (`http://localhost:5173`) |
| `npm run build` | Production build & static prerendering (25 routes) |
| `npm run preview` | Preview the production build |
| `npm run lint` | Run ESLint |
| `npm run format` | Format with Prettier |
| `npm run deploy` | Build and deploy to Cloudflare Pages |

---

## Deployment

### Frontend — Cloudflare Pages

- **Build command:** `npm run build`
- **Build output directory:** `dist/client` (see `wrangler.json`)
- **Environment variable:** `VITE_PDF_API_BASE_URL`

Or deploy via CLI: `npm run deploy` (requires `wrangler` login).

### Backend — Render

- **Service type:** Web Service
- **Environment:** Docker
- **Root directory:** `pdf-backend`
- **Dockerfile path:** `./Dockerfile`

Docker is recommended because the Python PDF tooling needs system-level packages.

---

## Backend API Overview

Base URL: `VITE_PDF_API_BASE_URL`

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/health` | Health check |
| `POST` | `/api/pdf/office-to-pdf` | Word/Excel/PowerPoint → PDF |
| `POST` | `/api/pdf/html-to-pdf` | HTML → PDF |
| `POST` | `/api/pdf-to-word` | PDF → DOCX |
| `POST` | `/api/pdf-to-excel` | PDF → XLSX (table extraction) |
| `POST` | `/api/pdf-to-powerpoint` | PDF → PPTX |
| `POST` | `/api/pdf-to-jpg` | PDF pages → JPG (ZIP for multi-page) |
| `POST` | `/api/compress` | Server-side PDF compression |
| `POST` | `/api/pdf/protect` · `/api/pdf/unlock` · `/api/pdf/redact` | Security operations |
| `POST` | `/api/pdf/compare` | Server-side PDF comparison |
| `POST` | `/api/pdf/batch/*` | Batch protect / unlock / watermark / header-footer / repair |
| `GET` | `/api/chat-pdf/status` | RAG configuration & model status |
| `POST` | `/api/chat-pdf/upload` · `/api/chat-pdf/ask` | Chat with PDF (RAG) |

All `POST` file endpoints accept `multipart/form-data` with a `file` field and return the processed file (or JSON for chat).

---

## Privacy & File Handling

- **Browser tools:** Files never leave the user's device. No upload, no tracking of document contents.
- **Server conversions:** Files are uploaded over HTTPS, processed, and temporary copies are automatically deleted. Uploaded documents are never used for advertising, profiling, or sale.
- Full details: https://pdfverse.site/privacy
- Report abuse: https://pdfverse.site/report-abuse

---

## SEO

- `public/sitemap.xml` — Submitted to Search Console
- `public/robots.txt` — Allows all, references sitemap
- Per-tool pages emit Open Graph / Twitter cards, `WebApplication` + `BreadcrumbList` JSON-LD, and `FAQPage` schema from the on-page FAQs
- `public/llms.txt` — LLM-friendly site summary

---

## License

MIT — see [LICENSE](LICENSE).
