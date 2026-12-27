# PDFVerse

[![GitHub release](https://img.shields.io/github/v/release/Surya-1301/PDFVerse)](https://github.com/Surya-1301/PDFVerse/releases)
[![Live site](https://img.shields.io/website?url=https%3A%2F%2Fpdfverse.site&label=live%20site)](https://pdfverse.site)
[![Android app](https://img.shields.io/badge/Android-APK_download-3DDC84?logo=android&logoColor=white)](https://downloadpdfverse.dpdns.org)
[![License](https://img.shields.io/github/license/Surya-1301/PDFVerse)](LICENSE)

![PDFVerse Home](public/og.png)

**Free online PDF editor & 43-tool PDF suite — edit, organize, convert, compress, protect, sign, OCR, summarize, translate, smart rename, and chat with PDFs right in your browser.**

No sign-up. No watermarks on output. Most tools run 100% locally on your device, so your documents never leave your computer.

<div align="center">

| 🌐 Live site | 📱 Android app |
|---|---|
| [pdfverse.site](https://pdfverse.site) | [downloadpdfverse.dpdns.org](https://downloadpdfverse.dpdns.org) |

</div>

---

## Design & UX

PDFVerse is crafted with an **Apple Fluid UI** design system:

- **Liquid Glass Surfaces**: Frosted translucent panels (`backdrop-filter: blur(...) saturate(...)`), hairline specular borders, and layered ambient depth.
- **Adaptive Themes**: Seamless **Dark** (Obsidian) and **Light** (Frosted Canvas) modes with **5 selectable accent themes** (`Violet`, `Sky`, `Emerald`, `Amber`, `Rose`).
- **Spotlight Tool Search**: Instant keyboard-accessible tool search modal via `⌘K` / `Ctrl+K`.
- **Fluid Motion**: Spring-curve hover/press interactions and reduced-motion support (`prefers-reduced-motion`).
- **Responsive Layout**: Equal-height tool & result panels on desktop, compact mobile tool cards, and a native-aware footer that automatically hides web-only download links inside the Android APK.

---

## Android App

![PDFVerse Download](public/screenshots/app.png)

PDFVerse is also available as a native Android app — all 43 tools wrapped with **Capacitor 8**.

📥 **Download:** https://downloadpdfverse.dpdns.org

- Free forever, no account needed
- Most tools work fully offline on your device
- **In-app APK updater** (`PDFVerseUpdater`): checks GitHub releases (including same-version rebuilt assets), verifies optional `.sha256` checksums when provided, shows download progress, and launches the Android installer in-app
- **OS Share Target & "Open with PDFVerse"** (`PDFVerseShareTarget`): share or open PDFs and images straight from Files, WhatsApp, or Gallery into the editor or tools
- **Deep links**: `https://pdfverse.site/...` App Links and `pdfverse://` URLs open directly inside the app
- **Native download notifications**: background blob saving with quick **Open** and **Delete** (trash) actions (`DownloadActionReceiver`)
- **Hardware back button handling**: dismisses open modals/search cleanly and prompts before leaving the PDF Editor with unsaved edits
- Every release ships as `Pdfverse-v<version>.apk`
- Signed release APK builds supported via GitHub Secrets (`ANDROID_KEYSTORE_*`)
- New releases are published on the [GitHub releases page](https://github.com/Surya-1301/PDFVerse/releases) — the download page always points to the latest APK

> Because the app is distributed outside the Play Store, Android may show a standard sideload warning when installing the APK directly.

---

## Features (43 Tools)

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

**Browser-first architecture.** The vast majority of tools run 100% client-side with `pdf-lib`, `pdfjs-dist`, and `tesseract.js` — files never leave your device. Heavy operations use dedicated Web Workers (`pdf.worker.ts` for off-thread `pdf-lib` merges, `/pdf.worker.min.mjs` for `pdfjs-dist`, and Tesseract WASM workers for OCR) with live, cancellable progress bars (`AbortController`).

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
│  │  ├─ tools/                # ToolRunner, ToolFAQ, ChatWithPdf, SummarizePdf, TranslatePdf, SmartRenamePdf, ComparePdf, RelatedTools
│  │  ├─ editor/               # PdfEditor, SignaturePad
│  │  ├─ site/                 # Header, Footer, ToolSearchModal, HowToUse, UpdateChecker, NativeAppBridge, Container
│  │  └─ theme/                # ThemeProvider, ThemeSwitcher
│  ├─ lib/
│  │  ├─ pdf/                  # toolkit, textlayer, export, tools, types, pdf.worker, workerClient
│  │  ├─ pdfTools.ts           # Catalog of all PDF tools
│  │  ├─ pdfEditorLaunch.ts    # Landing-to-editor & share-target file handoff
│  │  ├─ native.ts             # Capacitor native helpers
│  │  ├─ nativePlugins.ts      # Singleton-cached native plugin registrations
│  │  └─ toolFaqs.ts           # Per-tool FAQ content
│  ├─ router.tsx / client.tsx / start.ts / server.ts
│  └─ styles.css               # Apple Fluid UI tokens, Liquid Glass & themes
├─ pdf-backend/                # Conversion & RAG API (Node + Python, Docker)
│  ├─ server.js
│  ├─ rag.js
│  ├─ telegramBot.js
│  ├─ requirements.txt
│  └─ Dockerfile
├─ android/                    # Capacitor Android project (AppUpdaterPlugin, ShareTargetPlugin, DownloadActionReceiver)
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

Open http://localhost:3000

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
| `npm run dev` | Start the Vite dev server (`http://localhost:3000`) |
| `npm run build` | Production build & static prerendering (25 routes) |
| `npm run preview` | Preview the production build |
| `npm run lint` | Run ESLint |
| `npm run format` | Format with Prettier |
| `npm run deploy` | Build and deploy to Cloudflare Pages |

---

## Privacy & File Handling

- **Browser tools:** Files never leave the user's device. No upload, no tracking of document contents.
- **Server conversions:** Files are uploaded over HTTPS, processed, and temporary copies are automatically deleted. Uploaded documents are never used for advertising, profiling, or sale.
- Full details: https://pdfverse.site/privacy
- Report abuse: https://pdfverse.site/report-abuse

---

## License

MIT — see [LICENSE](LICENSE).
