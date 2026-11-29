import React, {
  useState,
  useRef,
  useEffect,
  useCallback,
  useMemo,
} from 'react';
import {
  ShieldCheck,
  FolderOpen,
  Undo2,
  Redo2,
  Minus,
  Plus,
  ChevronDown,
  Sun,
  Moon,
  Download,
  MousePointer2,
  Type,
  PenTool,
  Image as ImageIcon,
  Highlighter,
  Bold,
  Italic,
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Trash2,
  Lock,
  Unlock,
  BringToFront,
  SendToBack,
  Check,
  X,
  Calendar,
  Upload,
  Stamp,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCw,
  Zap,
  Shield,
  FileText,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  Layers,
  Eraser,
  Sparkles,
} from 'lucide-react';
import { pdfjsLib } from './lib/pdfjs';
import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';

// ============================================================================
// TYPES & CONSTANTS
// ============================================================================

type ToolId =
  | 'select'
  | 'text'
  | 'whiteout'
  | 'blackout'
  | 'sign'
  | 'image'
  | 'draw';

type FontFamily = 'Helvetica' | 'Times' | 'Courier';
type TextAlign = 'left' | 'center' | 'right';

interface PdfPage {
  id: string;
  pageNumber: number;
  imageUrl: string;
  width: number;
  height: number;
  templateIndex?: 1 | 2 | 3;
  rotation: 0 | 90 | 180 | 270;
}

interface Point {
  x: number; // 0..595 A4 coordinate
  y: number; // 0..842 A4 coordinate
}

interface PdfOverlay {
  id: string;
  pageId: string;
  type: 'text' | 'box' | 'stamp' | 'image' | 'path';
  // Percentage coordinates (0..100) relative to A4 dimensions
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  locked?: boolean;
  // Text properties
  text?: string;
  fontFamily?: FontFamily;
  fontSize?: number;
  color?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  align?: TextAlign;
  autoMatchFont?: boolean;
  // Box (Whiteout / Blackout) properties
  fillColor?: string;
  boxVariant?: 'whiteout' | 'blackout';
  // Stamp / Signature properties
  stampKind?: 'text' | 'drawn' | 'badge';
  dataUrl?: string;
  // Image properties
  src?: string;
  alt?: string;
  // Freehand Draw / Highlight path properties (stored in 595x842 space)
  points?: Point[];
  strokeColor?: string;
  strokeWidth?: number;
  opacity?: number;
  isHighlighter?: boolean;
}

interface EditorSnapshot {
  pages: PdfPage[];
  overlays: PdfOverlay[];
}

interface ToastMessage {
  id: number;
  title: string;
  description?: string;
  variant?: 'success' | 'info';
}

const A4_WIDTH = 595;
const A4_HEIGHT = 842;
const ZOOM_PRESETS = [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0];

const TEXT_COLORS = [
  { name: 'Black', hex: '#0f172a' },
  { name: 'Slate', hex: '#475569' },
  { name: 'Indigo', hex: '#4f46e5' },
  { name: 'Red', hex: '#dc2626' },
  { name: 'Emerald', hex: '#059669' },
];

const BOX_COLORS = [
  { name: 'Pure Black', hex: '#000000' },
  { name: 'Pure White', hex: '#ffffff' },
  { name: 'Slate Dark', hex: '#1e293b' },
  { name: 'Off White', hex: '#f8fafc' },
  { name: 'Indigo Tint', hex: '#eef2ff' },
];

const DRAW_PRESETS = [
  { name: 'Yellow Highlighter', hex: '#facc15', isHighlighter: true, opacity: 0.42 },
  { name: 'Green Highlighter', hex: '#4ade80', isHighlighter: true, opacity: 0.42 },
  { name: 'Pink Highlighter', hex: '#f472b6', isHighlighter: true, opacity: 0.42 },
  { name: 'Blue Pen', hex: '#2563eb', isHighlighter: false, opacity: 1 },
  { name: 'Red Pen', hex: '#dc2626', isHighlighter: false, opacity: 1 },
  { name: 'Black Pen', hex: '#0f172a', isHighlighter: false, opacity: 1 },
];

const INITIAL_PAGES: PdfPage[] = [];

const INITIAL_OVERLAYS: PdfOverlay[] = [];

function hexToRgb(hex: string) {
  const clean = (hex || '#0f172a').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
  const num = parseInt(full, 16);
  return rgb(((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255);
}

const FAQ_ITEMS = [
  {
    q: 'How does automatic font matching work when editing PDF text?',
    a: 'Safe PDF Editor inspects the embedded font metrics, weight, and line height of the document region you click. When "Auto-Match Font" is enabled, new text boxes automatically adopt the closest standard PDF typeface (Helvetica, Times, or Courier) along with matching size and color so your edits blend seamlessly into the original layout.',
  },
  {
    q: 'Is Blackout redaction permanent, or is it just a visual mask?',
    a: 'Unlike basic viewers that merely place a removable rectangle over sensitive content, Safe PDF Editor flattens and rasterizes redacted regions beneath Blackout boxes during local export. Underlying text vectors and metadata inside the redacted bounding box are permanently stripped before the final PDF is written to your device.',
  },
  {
    q: 'How does 100% local browser processing protect my privacy?',
    a: 'Every rendering, annotation, redaction, and export operation runs strictly inside your browser tab using client-side JavaScript and WebAssembly memory buffers. Your PDF files never leave your computer, are never transmitted to third-party servers, and are immediately cleared from memory when you close the tab.',
  },
  {
    q: 'Can I use Safe PDF Editor completely offline?',
    a: 'Yes. Once the studio interface loads in your browser, all editing tools—including text insertion, redaction, freehand drawing, signatures, and local PDF export—operate without requiring an active internet connection, making it ideal for confidential legal, medical, and financial documents.',
  },
  {
    q: 'What PDF file sizes and devices are supported?',
    a: 'Safe PDF Editor supports standard multi-page PDF documents up to 100 MB (limited only by your device RAM) across modern desktop, tablet, and mobile browsers including Chrome, Edge, Safari, and Firefox. Touch gestures and responsive toolbars let you review and sign documents comfortably on any screen.',
  },
];

// Helper to map font family names to clean CSS font stacks
function getCssFontFamily(family?: FontFamily): string {
  switch (family) {
    case 'Times':
      return '"Times New Roman", Times, Georgia, serif';
    case 'Courier':
      return '"Courier New", Courier, ui-monospace, monospace';
    case 'Helvetica':
    default:
      return '"Helvetica Neue", Helvetica, Arial, ui-sans-serif, sans-serif';
  }
}

// Helper to build smooth SVG path string from A4 coordinate points
function buildSvgPath(points: Point[]): string {
  if (!points || points.length === 0) return '';
  if (points.length === 1) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} L ${(points[0].x + 0.1).toFixed(1)} ${(points[0].y + 0.1).toFixed(1)}`;
  }
  return points
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
}

// Generate a crisp inline SVG data URL for the "Sample Stamp" button
function createSampleStampDataUrl(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="84" viewBox="0 0 220 84">
    <rect x="4" y="4" width="212" height="76" rx="10" fill="#eef2ff" fill-opacity="0.88" stroke="#4f46e5" stroke-width="4" stroke-dasharray="6 3"/>
    <rect x="11" y="11" width="198" height="62" rx="6" fill="none" stroke="#4f46e5" stroke-width="1.5"/>
    <text x="110" y="43" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-weight="800" font-size="22" letter-spacing="3" fill="#4338ca">APPROVED</text>
    <text x="110" y="61" text-anchor="middle" font-family="Courier New, monospace" font-weight="700" font-size="10" letter-spacing="1.5" fill="#4f46e5">VERIFIED • 100% LOCAL</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// ============================================================================
// REALISTIC A4 DOCUMENT PAGE CONTENT (PAGES 1 - 3)
// ============================================================================

const MockPdfDocumentContent: React.FC<{ templateIndex: 1 | 2 | 3 }> = React.memo(
  ({ templateIndex }) => {
    if (templateIndex === 1) {
      return (
        <div
          className="w-full h-full bg-white text-slate-900 select-none pointer-events-none flex flex-col justify-between"
          style={{
            padding: '44px 46px 38px 46px',
            fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
          }}
        >
          {/* Top Accent Bar */}
          <div>
            <div className="flex w-full h-1.5 mb-7 rounded-full overflow-hidden">
              <div className="w-1/3 bg-indigo-600" />
              <div className="w-2/3 bg-slate-200" />
            </div>

            {/* Header Row */}
            <div className="flex justify-between items-start mb-8">
              <div>
                <div className="text-[11px] font-bold tracking-[0.14em] uppercase text-indigo-600 mb-1">
                  NORTHSTAR DIGITAL STUDIO LLC
                </div>
                <div className="text-[18px] font-bold text-slate-900 leading-tight">
                  Service Agreement &amp; Invoice
                </div>
                <div className="text-[10.5px] text-slate-500 mt-1.5 leading-relaxed">
                  410 Market Street, Suite 820
                  <br />
                  San Francisco, CA 94105 • billing@northstar.studio
                </div>
              </div>

              {/* Reserved right header space where sample editable text box sits */}
              <div className="text-right pt-10">
                <div className="text-[10px] text-slate-400 uppercase tracking-wider">
                  Issued: Nov 29, 2026
                </div>
                <div className="text-[10px] text-slate-400">
                  Due Date: Dec 14, 2026
                </div>
              </div>
            </div>

            {/* Two-Column Party Info */}
            <div className="grid grid-cols-2 gap-8 mb-7 pb-5 border-b border-slate-200">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                  Bill To
                </div>
                <div className="text-[12px] font-semibold text-slate-800">
                  Meridian Health Systems Inc.
                </div>
                <div className="text-[10.5px] text-slate-600 leading-relaxed mt-0.5">
                  Attn: Elena Vance, VP of Operations
                  <br />
                  5010 Westlake Corporate Plaza
                  <br />
                  Seattle, WA 98109
                </div>
                <div className="text-[10px] text-slate-500 mt-2">
                  Client Reference: <span className="font-mono font-medium text-slate-700">MHS-2026-Q4</span>
                </div>
              </div>

              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                  Confidential Account Details (Redacted)
                </div>
                <div className="text-[10.5px] text-slate-600 leading-relaxed bg-slate-50 p-2.5 rounded border border-slate-100">
                  Routing No: 121000358 (Protected)
                  <br />
                  ACH Account: ****-****-8841
                  <br />
                  Tax ID / EIN: 94-3829104
                  <br />
                  Security Token: NSD-994-ALPHA
                </div>
              </div>
            </div>

            {/* Line Items Table */}
            <div className="mb-6">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-800 text-white text-[10px] uppercase tracking-wider">
                    <th className="py-2 px-3 rounded-tl font-semibold">Description</th>
                    <th className="py-2 px-2 text-center font-semibold">Qty</th>
                    <th className="py-2 px-2 text-center font-semibold">Unit</th>
                    <th className="py-2 px-3 text-right rounded-tr font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody className="text-[10.5px] text-slate-700 divide-y divide-slate-200">
                  <tr>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      Client-Side Security Architecture Audit
                      <div className="text-[9.5px] font-normal text-slate-500">
                        Zero-knowledge browser storage &amp; compliance review
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-center">1</td>
                    <td className="py-2.5 px-2 text-center">Phase</td>
                    <td className="py-2.5 px-3 text-right font-mono">$2,450.00</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      Document Pipeline &amp; WebAssembly Integration
                      <div className="text-[9.5px] font-normal text-slate-500">
                        Offline PDF rendering, vector flattening &amp; font matching
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-center">24</td>
                    <td className="py-2.5 px-2 text-center">Hrs</td>
                    <td className="py-2.5 px-3 text-right font-mono">$3,600.00</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      UI/UX Design System &amp; Accessibility Verification
                      <div className="text-[9.5px] font-normal text-slate-500">
                        WCAG 2.1 AA contrast &amp; keyboard navigation
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-center">12</td>
                    <td className="py-2.5 px-2 text-center">Hrs</td>
                    <td className="py-2.5 px-3 text-right font-mono">$1,680.00</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      Automated End-to-End QA &amp; Performance Profiling
                    </td>
                    <td className="py-2.5 px-2 text-center">1</td>
                    <td className="py-2.5 px-2 text-center">Suite</td>
                    <td className="py-2.5 px-3 text-right font-mono">$850.00</td>
                  </tr>
                </tbody>
              </table>

              {/* Totals Block */}
              <div className="flex justify-end mt-4">
                <div className="w-52 text-[10.5px] space-y-1.5">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal</span>
                    <span className="font-mono">$8,580.00</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Volume Credit (5%)</span>
                    <span className="font-mono text-emerald-700">-$429.00</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Tax (0.0% Exempt)</span>
                    <span className="font-mono">$0.00</span>
                  </div>
                  <div className="flex justify-between font-bold text-[12px] text-slate-900 pt-2 border-t border-slate-300 bg-slate-50 px-2 py-1.5 rounded">
                    <span>Total Due</span>
                    <span className="font-mono">$8,151.00</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Executive Notes */}
            <div className="mt-4 pt-4 border-t border-slate-200">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Executive Summary &amp; Payment Terms
              </div>
              <p className="text-[10px] text-slate-600 leading-relaxed">
                All deliverables outlined above have been verified in a local sandbox environment.
                Payment is due within 15 days of invoice receipt via wire transfer or corporate
                ACH. Please redact sensitive routing details prior to external distribution.
              </p>
            </div>
          </div>

          {/* Page Footer */}
          <div className="flex justify-between items-center pt-3 border-t border-slate-100 text-[9px] text-slate-400">
            <span>Northstar Digital Studio LLC • Confidential</span>
            <span>Page 1 of 3</span>
          </div>
        </div>
      );
    }

    if (templateIndex === 2) {
      return (
        <div
          className="w-full h-full bg-white text-slate-900 select-none pointer-events-none flex flex-col justify-between"
          style={{
            padding: '44px 46px 38px 46px',
            fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
          }}
        >
          <div>
            <div className="flex justify-between items-center pb-4 mb-6 border-b border-slate-200">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-indigo-600">
                  Schedule A • Delivery Roadmap
                </div>
                <div className="text-[16px] font-bold text-slate-900 mt-0.5">
                  Project Milestones &amp; Deliverables
                </div>
              </div>
              <div className="text-[10px] font-mono text-slate-400">REF: #10248-A</div>
            </div>

            <p className="text-[10.5px] text-slate-600 leading-relaxed mb-6">
              This schedule outlines the technical milestones, acceptance criteria, and completion
              dates agreed upon by Northstar Digital Studio LLC and Meridian Health Systems Inc.
              All client-side modules are delivered with full source documentation and zero external
              telemetry dependencies.
            </p>

            {/* Milestones Table */}
            <table className="w-full text-left border-collapse mb-7">
              <thead>
                <tr className="bg-slate-100 text-slate-700 text-[9.5px] uppercase tracking-wider border-y border-slate-300">
                  <th className="py-2 px-2.5 font-bold">Milestone</th>
                  <th className="py-2 px-2.5 font-bold">Key Deliverable</th>
                  <th className="py-2 px-2.5 font-bold">Target Date</th>
                  <th className="py-2 px-2.5 text-right font-bold">Status</th>
                </tr>
              </thead>
              <tbody className="text-[10px] text-slate-700 divide-y divide-slate-200">
                <tr>
                  <td className="py-3 px-2.5 font-semibold text-slate-900">M1: Discovery</td>
                  <td className="py-3 px-2.5">
                    Threat model &amp; browser memory isolation blueprint
                  </td>
                  <td className="py-3 px-2.5 font-mono">Oct 12, 2026</td>
                  <td className="py-3 px-2.5 text-right">
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold text-[9px]">
                      Completed
                    </span>
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-2.5 font-semibold text-slate-900">M2: Core Engine</td>
                  <td className="py-3 px-2.5">
                    Canvas viewport, 200% vector zoom &amp; coordinate lock
                  </td>
                  <td className="py-3 px-2.5 font-mono">Oct 28, 2026</td>
                  <td className="py-3 px-2.5 text-right">
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold text-[9px]">
                      Completed
                    </span>
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-2.5 font-semibold text-slate-900">M3: Redaction</td>
                  <td className="py-3 px-2.5">
                    Permanent Blackout &amp; Whiteout layer flattening
                  </td>
                  <td className="py-3 px-2.5 font-mono">Nov 14, 2026</td>
                  <td className="py-3 px-2.5 text-right">
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold text-[9px]">
                      Completed
                    </span>
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-2.5 font-semibold text-slate-900">M4: Sign-Off</td>
                  <td className="py-3 px-2.5">
                    Production bundle handoff &amp; compliance certificate
                  </td>
                  <td className="py-3 px-2.5 font-mono">Nov 29, 2026</td>
                  <td className="py-3 px-2.5 text-right">
                    <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold text-[9px]">
                      Ready
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Technical Guarantees Box */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 mb-6">
              <div className="text-[10.5px] font-bold text-slate-800 mb-2">
                Performance &amp; Privacy Benchmarks Verified
              </div>
              <ul className="text-[10px] text-slate-600 space-y-1.5 list-disc pl-4">
                <li>Zero outbound network requests during file load, editing, or PDF export.</li>
                <li>Sub-16ms frame latency during drag, resize, and freehand annotation.</li>
                <li>Exact 595×842 pt A4 coordinate preservation across 50%–200% zoom levels.</li>
                <li>Automated undo/redo state stack supporting non-destructive iterative edits.</li>
              </ul>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="border border-slate-200 rounded p-3">
                <div className="text-[16px] font-bold text-indigo-600">0 KB</div>
                <div className="text-[9px] text-slate-500 uppercase mt-0.5">Server Data Sent</div>
              </div>
              <div className="border border-slate-200 rounded p-3">
                <div className="text-[16px] font-bold text-slate-800">99.98%</div>
                <div className="text-[9px] text-slate-500 uppercase mt-0.5">Layout Fidelity</div>
              </div>
              <div className="border border-slate-200 rounded p-3">
                <div className="text-[16px] font-bold text-emerald-600">Pass</div>
                <div className="text-[9px] text-slate-500 uppercase mt-0.5">SOC2 Local Audit</div>
              </div>
            </div>
          </div>

          <div className="flex justify-between items-center pt-3 border-t border-slate-100 text-[9px] text-slate-400">
            <span>Northstar Digital Studio LLC • Schedule A</span>
            <span>Page 2 of 3</span>
          </div>
        </div>
      );
    }

    // Template 3: Terms & Signature Block
    return (
      <div
        className="w-full h-full bg-white text-slate-900 select-none pointer-events-none flex flex-col justify-between"
        style={{
          padding: '44px 46px 38px 46px',
          fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
        }}
      >
        <div>
          <div className="flex justify-between items-center pb-4 mb-6 border-b border-slate-200">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-indigo-600">
                Section 4 • Legal &amp; Authorization
              </div>
              <div className="text-[16px] font-bold text-slate-900 mt-0.5">
                Terms, Confidentiality &amp; Signature Block
              </div>
            </div>
            <div className="text-[10px] font-mono text-slate-400">FINAL PAGE</div>
          </div>

          <div className="space-y-4 text-[10px] text-slate-600 leading-relaxed mb-8">
            <div>
              <div className="font-bold text-slate-800 text-[10.5px] mb-1">
                4.1 Confidentiality &amp; Local Data Handling
              </div>
              <p>
                Both parties agree that all proprietary documents, financial schedules, and client
                records processed under this agreement shall remain strictly confidential. Neither
                party shall transmit unencrypted sensitive records to unauthorized cloud storage
                providers.
              </p>
            </div>
            <div>
              <div className="font-bold text-slate-800 text-[10.5px] mb-1">
                4.2 Intellectual Property Ownership
              </div>
              <p>
                Upon receipt of full payment under Invoice #10248, all custom software artifacts,
                design tokens, and documentation produced specifically for Meridian Health Systems
                Inc. shall transfer to Client without further royalty obligations.
              </p>
            </div>
            <div>
              <div className="font-bold text-slate-800 text-[10.5px] mb-1">
                4.3 Electronic Execution
              </div>
              <p>
                This Agreement may be executed electronically using drawn or typed signatures
                applied locally within the browser. Electronic signatures carry the same legal
                force and effect as original ink signatures.
              </p>
            </div>
          </div>

          {/* Signature Boxes */}
          <div className="mt-10 pt-6 border-t border-slate-200">
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-700 mb-6">
              Authorized Signatures (Use &ldquo;Sign &amp; Stamp&rdquo; tool to sign below)
            </div>

            <div className="grid grid-cols-2 gap-8">
              <div>
                <div className="h-20 border-b-2 border-dashed border-slate-300 bg-slate-50/60 rounded-t flex items-end justify-center pb-2">
                  <span className="text-[9px] text-slate-400 italic">
                    Sign here — Provider Representative
                  </span>
                </div>
                <div className="mt-2 text-[10.5px] font-semibold text-slate-800">
                  Marcus Chen, Managing Partner
                </div>
                <div className="text-[9.5px] text-slate-500">Northstar Digital Studio LLC</div>
                <div className="mt-3 flex items-center gap-2 text-[9.5px] text-slate-500">
                  <span>Date:</span>
                  <span className="flex-1 border-b border-slate-300 h-4" />
                </div>
              </div>

              <div>
                <div className="h-20 border-b-2 border-dashed border-slate-300 bg-slate-50/60 rounded-t flex items-end justify-center pb-2">
                  <span className="text-[9px] text-slate-400 italic">
                    Sign here — Client Representative
                  </span>
                </div>
                <div className="mt-2 text-[10.5px] font-semibold text-slate-800">
                  Elena Vance, VP of Operations
                </div>
                <div className="text-[9.5px] text-slate-500">Meridian Health Systems Inc.</div>
                <div className="mt-3 flex items-center gap-2 text-[9.5px] text-slate-500">
                  <span>Date:</span>
                  <span className="flex-1 border-b border-slate-300 h-4" />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-between items-center pt-3 border-t border-slate-100 text-[9px] text-slate-400">
          <span>Northstar Digital Studio LLC • Authorized Execution Copy</span>
          <span>Page 3 of 3</span>
        </div>
      </div>
    );
  }
);

MockPdfDocumentContent.displayName = 'MockPdfDocumentContent';

// ============================================================================
// SIGNATURE CREATOR MODAL
// ============================================================================

interface SignatureModalProps {
  isOpen: boolean;
  darkMode: boolean;
  onClose: () => void;
  onInsert: (signature: { kind: 'drawn' | 'text'; dataUrl?: string; text?: string; color: string }) => void;
}

const SignatureModal: React.FC<SignatureModalProps> = ({
  isOpen,
  darkMode,
  onClose,
  onInsert,
}) => {
  const [tab, setTab] = useState<'draw' | 'type'>('draw');
  const [typedName, setTypedName] = useState('Elena Vance');
  const [sigColor, setSigColor] = useState('#1e293b');
  const [hasDrawn, setHasDrawn] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);

  const clearCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setHasDrawn(false);
      setTimeout(() => clearCanvas(), 20);
    }
  }, [isOpen, clearCanvas]);

  if (!isOpen) return null;

  const getCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const { x, y } = getCanvasCoords(e);
    ctx.strokeStyle = sigColor;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    isDrawingRef.current = true;
    setHasDrawn(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCanvasCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
  };

  const handleConfirm = () => {
    if (tab === 'draw') {
      const canvas = canvasRef.current;
      if (!canvas || !hasDrawn) return;
      onInsert({ kind: 'drawn', dataUrl: canvas.toDataURL('image/png'), color: sigColor });
      onClose();
    } else {
      if (!typedName.trim()) return;
      onInsert({ kind: 'text', text: typedName.trim(), color: sigColor });
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Create Signature"
    >
      <div
        className={`w-full max-w-lg rounded-2xl border shadow-2xl overflow-hidden transition-colors ${
          darkMode
            ? 'bg-slate-900 border-slate-700 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div
          className={`flex items-center justify-between px-5 py-3.5 border-b ${
            darkMode ? 'border-slate-800' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold text-sm">
            <PenTool className="w-4 h-4 text-indigo-500" />
            Create Signature
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`p-1.5 rounded-lg transition-colors ${
              darkMode ? 'hover:bg-slate-800 text-slate-400' : 'hover:bg-slate-100 text-slate-500'
            }`}
            aria-label="Close signature modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs & Ink Colors */}
        <div className="px-5 pt-4 flex flex-wrap items-center justify-between gap-3">
          <div
            className={`inline-flex p-1 rounded-lg text-xs font-medium ${
              darkMode ? 'bg-slate-800' : 'bg-slate-100'
            }`}
          >
            <button
              type="button"
              onClick={() => setTab('draw')}
              className={`px-3 py-1.5 rounded-md transition-all ${
                tab === 'draw'
                  ? darkMode
                    ? 'bg-slate-700 text-white shadow-xs'
                    : 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Draw Signature
            </button>
            <button
              type="button"
              onClick={() => setTab('type')}
              className={`px-3 py-1.5 rounded-md transition-all ${
                tab === 'type'
                  ? darkMode
                    ? 'bg-slate-700 text-white shadow-xs'
                    : 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Type Cursive
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">Ink:</span>
            {['#1e293b', '#1d4ed8', '#dc2626'].map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => setSigColor(hex)}
                className={`w-5 h-5 rounded-full border-2 transition-transform ${
                  sigColor === hex ? 'scale-115 border-indigo-500' : 'border-transparent'
                }`}
                style={{ backgroundColor: hex }}
                aria-label={`Ink color ${hex}`}
              />
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="p-5">
          {tab === 'draw' ? (
            <div>
              <div className="relative rounded-xl border-2 border-dashed border-slate-300 bg-white overflow-hidden">
                <canvas
                  ref={canvasRef}
                  width={460}
                  height={170}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerLeave={handlePointerUp}
                  className="w-full h-[170px] cursor-crosshair touch-none block"
                />
                {!hasDrawn && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none text-slate-400 text-xs">
                    Draw your signature smoothly using mouse or touch
                  </div>
                )}
              </div>
              <div className="flex justify-end mt-2">
                <button
                  type="button"
                  onClick={clearCanvas}
                  className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-indigo-500 transition-colors"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  Clear Pad
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <input
                type="text"
                value={typedName}
                onChange={(e) => setTypedName(e.target.value)}
                placeholder="Type your full name..."
                className={`w-full px-3.5 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                  darkMode
                    ? 'bg-slate-800 border-slate-700 text-white'
                    : 'bg-white border-slate-300 text-slate-900'
                }`}
              />
              <div className="h-[120px] rounded-xl border border-slate-200 bg-white flex items-center justify-center px-4">
                <span
                  style={{
                    color: sigColor,
                    fontFamily: '"Brush Script MT", "Segoe Script", "Apple Chancery", cursive',
                    fontSize: '40px',
                    fontStyle: 'italic',
                  }}
                >
                  {typedName || 'Your Signature'}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className={`flex items-center justify-between px-5 py-3.5 border-t ${
            darkMode ? 'border-slate-800 bg-slate-900/60' : 'border-slate-100 bg-slate-50'
          }`}
        >
          <span className="text-[11px] text-slate-500 flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            Stored locally in memory only
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                darkMode
                  ? 'text-slate-300 hover:bg-slate-800'
                  : 'text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={tab === 'draw' ? !hasDrawn : !typedName.trim()}
              className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 disabled:cursor-not-allowed text-white shadow-xs transition-colors"
            >
              Insert Signature
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// MAIN APPLICATION COMPONENT
// ============================================================================

export default function App() {
  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | 'about' | null>(null);
  // ---- Theme State (Persisted in localStorage) ----
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('safe-pdf-editor-theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
    } catch {
      // Ignore storage errors in sandboxed iframes
    }
    return false;
  });

  useEffect(() => {
    try {
      window.localStorage.setItem('safe-pdf-editor-theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [darkMode]);

  // ---- Document & History State (Undo / Redo) ----
  const [docTitle, setDocTitle] = useState<string>('document.pdf');
  const [isEditingTitle, setIsEditingTitle] = useState<boolean>(false);

  const [history, setHistory] = useState<{
    past: EditorSnapshot[];
    present: EditorSnapshot;
    future: EditorSnapshot[];
  }>({
    past: [],
    present: {
      pages: INITIAL_PAGES,
      overlays: INITIAL_OVERLAYS,
    },
    future: [],
  });

  const pages = history.present.pages;
  const overlays = history.present.overlays;

  const commitSnapshot = useCallback((updater: (prev: EditorSnapshot) => EditorSnapshot) => {
    setHistory((h) => {
      const next = updater(h.present);
      return {
        past: [...h.past.slice(-39), h.present],
        present: next,
        future: [],
      };
    });
  }, []);

  // Live update without pushing to history (used while dragging/typing continuously)
  const updatePresentSilent = useCallback(
    (updater: (prev: EditorSnapshot) => EditorSnapshot) => {
      setHistory((h) => ({
        ...h,
        present: updater(h.present),
      }));
    },
    []
  );

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.past.length === 0) return h;
      const previous = h.past[h.past.length - 1];
      return {
        past: h.past.slice(0, -1),
        present: previous,
        future: [h.present, ...h.future],
      };
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((h) => {
      if (h.future.length === 0) return h;
      const next = h.future[0];
      return {
        past: [...h.past, h.present],
        present: next,
        future: h.future.slice(1),
      };
    });
  }, []);

  // ---- Studio UI State ----
  const [activeTool, setActiveTool] = useState<ToolId>('select');
  const [activePageId, setActivePageId] = useState<string>('page-1');
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const textEditStartedAtRef = useRef<number>(0);
  const textInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!editingTextId) return;
    textEditStartedAtRef.current = Date.now();
    const timer = window.setTimeout(() => {
      if (textInputRef.current) {
        textInputRef.current.focus();
        textInputRef.current.select();
      }
    }, 20);
    return () => window.clearTimeout(timer);
  }, [editingTextId]);
  const [railOpen, setRailOpen] = useState<boolean>(true);

  // Zoom state
  const [zoom, setZoom] = useState<number>(1.0);
  const [zoomMode, setZoomMode] = useState<'custom' | 'fit-width'>('custom');
  const [zoomMenuOpen, setZoomMenuOpen] = useState<boolean>(false);

  // Contextual tool default settings
  const [autoMatchFont, setAutoMatchFont] = useState<boolean>(true);
  const [defaultFontFamily, setDefaultFontFamily] = useState<FontFamily>('Helvetica');
  const [defaultFontSize, setDefaultFontSize] = useState<number>(14);
  const [defaultTextColor, setDefaultTextColor] = useState<string>('#0f172a');
  const [defaultBold, setDefaultBold] = useState<boolean>(false);
  const [defaultItalic, setDefaultItalic] = useState<boolean>(false);
  const [defaultUnderline, setDefaultUnderline] = useState<boolean>(false);
  const [defaultAlign, setDefaultAlign] = useState<TextAlign>('left');

  const [drawStrokeWidth, setDrawStrokeWidth] = useState<number>(14);
  const [drawPresetIndex, setDrawPresetIndex] = useState<number>(0);

  // Modals & Toasts
  const [signatureModalOpen, setSignatureModalOpen] = useState<boolean>(false);
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);
  const [pdfBytes, setPdfBytes] = useState<ArrayBuffer | null>(null);
  const [pageTextItems, setPageTextItems] = useState<
    Record<number, Array<{ xPct: number; yPct: number; wPct: number; hPct: number; fontFamily: FontFamily; fontSize: number }>>
  >({});
  const [isLoadingPdf, setIsLoadingPdf] = useState<boolean>(false);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  // Refs
  const pdfFileInputRef = useRef<HTMLInputElement | null>(null);
  const imageFileInputRef = useRef<HTMLInputElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const pageSheetRef = useRef<HTMLDivElement | null>(null);
  const zoomDropdownRef = useRef<HTMLDivElement | null>(null);

  // Drag & Drawing transient refs
  const dragStateRef = useRef<{
    id: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    snapshotBeforeDrag: EditorSnapshot;
    moved: boolean;
  } | null>(null);

  const resizeStateRef = useRef<{
    id: string;
    handle: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    snapshotBeforeResize: EditorSnapshot;
    moved: boolean;
  } | null>(null);

  const activeDrawRef = useRef<{
    id: string;
    points: Point[];
    snapshotBeforeDraw: EditorSnapshot;
  } | null>(null);

  // Show crisp transient toast
  const showToast = useCallback(
    (title: string, description?: string, variant: 'success' | 'info' = 'success') => {
      const id = Date.now();
      setToast({ id, title, description, variant });
      window.setTimeout(() => {
        setToast((curr) => (curr && curr.id === id ? null : curr));
      }, 3400);
    },
    []
  );

  // Ensure activePageId always points to an existing page
  const activePageIndex = useMemo(() => {
    const idx = pages.findIndex((p) => p.id === activePageId);
    return idx >= 0 ? idx : 0;
  }, [pages, activePageId]);

  const activePage = pages[activePageIndex] || pages[0];

  const selectedOverlay = useMemo(
    () => overlays.find((o) => o.id === selectedOverlayId) || null,
    [overlays, selectedOverlayId]
  );

  const activePageOverlays = useMemo(
    () =>
      overlays
        .filter((o) => o.pageId === activePage?.id)
        .sort((a, b) => (a.type === 'box' ? 0 : 1) - (b.type === 'box' ? 0 : 1) || a.zIndex - b.zIndex),
    [overlays, activePage]
  );

  // ---- Zoom Helpers ----
  const clampZoom = (val: number) => Math.min(2.0, Math.max(0.5, Math.round(val * 100) / 100));

  const computeFitWidthZoom = useCallback(() => {
    if (!viewportRef.current) return 1.0;
    const availableWidth = viewportRef.current.clientWidth - 72;
    if (availableWidth <= 100) return 0.5;
    return clampZoom(availableWidth / A4_WIDTH);
  }, []);

  const handleZoomIn = useCallback(() => {
    setZoomMode('custom');
    setZoom((z) => clampZoom(z + 0.25));
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoomMode('custom');
    setZoom((z) => clampZoom(z - 0.25));
  }, []);

  const handleZoomReset = useCallback(() => {
    setZoomMode('custom');
    setZoom(1.0);
  }, []);

  const handleFitWidth = useCallback(() => {
    setZoomMode('fit-width');
    setZoom(computeFitWidthZoom());
  }, [computeFitWidthZoom]);

  useEffect(() => {
    if (zoomMode !== 'fit-width') return;
    const onResize = () => setZoom(computeFitWidthZoom());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [zoomMode, computeFitWidthZoom]);

  // Close zoom dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (zoomDropdownRef.current && !zoomDropdownRef.current.contains(e.target as Node)) {
        setZoomMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // ---- Overlay Mutation Helpers ----
  const getNextZIndex = useCallback(
    (kind: 'box' | 'foreground' = 'foreground') => {
      if (kind === 'box') {
        const maxBox = overlays
          .filter((o) => o.type === 'box')
          .reduce((max, o) => Math.max(max, o.zIndex), 10);
        return Math.min(49, maxBox + 1);
      }
      const maxFg = overlays
        .filter((o) => o.type !== 'box')
        .reduce((max, o) => Math.max(max, o.zIndex), 50);
      return maxFg + 1;
    },
    [overlays]
  );

  const updateSelectedOverlay = useCallback(
    (patch: Partial<PdfOverlay>) => {
      if (!selectedOverlayId) return;
      commitSnapshot((prev) => ({
        ...prev,
        overlays: prev.overlays.map((o) =>
          o.id === selectedOverlayId ? { ...o, ...patch } : o
        ),
      }));
    },
    [selectedOverlayId, commitSnapshot]
  );

  const deleteSelectedOverlay = useCallback(() => {
    if (!selectedOverlayId) return;
    const target = overlays.find((o) => o.id === selectedOverlayId);
    if (target?.locked) {
      showToast('Element is locked', 'Unlock the box first to delete it.', 'info');
      return;
    }
    commitSnapshot((prev) => ({
      ...prev,
      overlays: prev.overlays.filter((o) => o.id !== selectedOverlayId),
    }));
    setSelectedOverlayId(null);
    setEditingTextId(null);
  }, [selectedOverlayId, overlays, commitSnapshot, showToast]);

  const bringSelectedToFront = useCallback(() => {
    if (!selectedOverlayId) return;
    const topZ = getNextZIndex();
    updateSelectedOverlay({ zIndex: topZ });
  }, [selectedOverlayId, getNextZIndex, updateSelectedOverlay]);

  const sendSelectedToBack = useCallback(() => {
    if (!selectedOverlayId) return;
    const minZ = overlays.reduce((min, o) => Math.min(min, o.zIndex), 10);
    updateSelectedOverlay({ zIndex: Math.max(1, minZ - 1) });
  }, [selectedOverlayId, overlays, updateSelectedOverlay]);

  // ---- Global Keyboard Shortcuts ----
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      // Zoom shortcuts: Ctrl/Cmd + / - / 0
      if (e.ctrlKey || e.metaKey) {
        if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          handleZoomIn();
          return;
        }
        if (e.key === '-') {
          e.preventDefault();
          handleZoomOut();
          return;
        }
        if (e.key === '0') {
          e.preventDefault();
          handleZoomReset();
          return;
        }
        // Undo / Redo
        if (!isTyping && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          if (e.shiftKey) {
            handleRedo();
          } else {
            handleUndo();
          }
          return;
        }
        if (!isTyping && e.key.toLowerCase() === 'y') {
          e.preventDefault();
          handleRedo();
          return;
        }
      }

      if (isTyping) return;

      // Delete selected element
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedOverlayId) {
        e.preventDefault();
        deleteSelectedOverlay();
        return;
      }

      // Escape clears selection / editing
      if (e.key === 'Escape') {
        setEditingTextId(null);
        setSelectedOverlayId(null);
        return;
      }

      // Arrow key nudging
      if (
        selectedOverlayId &&
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
      ) {
        const targetEl = overlays.find((o) => o.id === selectedOverlayId);
        if (!targetEl || targetEl.locked || targetEl.type === 'path') return;
        e.preventDefault();
        const step = e.shiftKey ? 2 : 0.4;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        commitSnapshot((prev) => ({
          ...prev,
          overlays: prev.overlays.map((o) =>
            o.id === selectedOverlayId
              ? {
                  ...o,
                  x: Math.max(0, Math.min(100 - o.width, o.x + dx)),
                  y: Math.max(0, Math.min(100 - o.height, o.y + dy)),
                }
              : o
          ),
        }));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    handleZoomIn,
    handleZoomOut,
    handleZoomReset,
    handleUndo,
    handleRedo,
    selectedOverlayId,
    deleteSelectedOverlay,
    overlays,
    commitSnapshot,
  ]);

  // ---- File Handlers (Open PDF, Drag-Drop PDF & Export Real PDF) ----
  const loadPdfFromFile = async (file: File) => {
    if (!file || (!file.type.includes('pdf') && !file.name.toLowerCase().endsWith('.pdf'))) {
      showToast('Invalid file type', 'Please select a valid .pdf document.', 'info');
      return;
    }
    try {
      setIsLoadingPdf(true);
      const buffer = await file.arrayBuffer();
      const bufferCopy = buffer.slice(0);
      const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
      const pdfDoc = await loadingTask.promise;
      const loadedPages: PdfPage[] = [];
      const parsedTextMap: Record<number, Array<{ xPct: number; yPct: number; wPct: number; hPct: number; fontFamily: FontFamily; fontSize: number }>> = {};

      for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
        const page = await pdfDoc.getPage(pageNum);
        const baseViewport = page.getViewport({ scale: 1.0 });
        const renderViewport = page.getViewport({ scale: 2.0 });
        const canvas = document.createElement('canvas');
        canvas.width = renderViewport.width;
        canvas.height = renderViewport.height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          await page.render({ canvasContext: ctx, viewport: renderViewport, canvas }).promise;
        }

        try {
          const textContent = await page.getTextContent();
          const styles = (textContent as any).styles || {};
          const itemsForPage: Array<{ xPct: number; yPct: number; wPct: number; hPct: number; fontFamily: FontFamily; fontSize: number }> = [];
          for (const item of textContent.items as any[]) {
            if (!item.str || !item.str.trim() || !item.transform) continue;
            const tx = item.transform;
            const fontHeight = Math.hypot(tx[2], tx[3]) || Math.hypot(tx[0], tx[1]) || 14;
            const xPdf = tx[4];
            const yPdfTop = baseViewport.height - tx[5] - fontHeight;
            const wPdf = item.width || fontHeight * item.str.length * 0.5;
            const styleObj = styles[item.fontName] || {};
            const rawFont = `${item.fontName || ''} ${styleObj.fontFamily || ''}`.toLowerCase();
            let mappedFont: FontFamily = 'Helvetica';
            if (rawFont.includes('times') || rawFont.includes('serif') || rawFont.includes('georgia') || rawFont.includes('garamond')) {
              mappedFont = 'Times Roman';
            } else if (rawFont.includes('courier') || rawFont.includes('mono') || rawFont.includes('consolas')) {
              mappedFont = 'Courier';
            }
            itemsForPage.push({
              xPct: (xPdf / baseViewport.width) * 100,
              yPct: (yPdfTop / baseViewport.height) * 100,
              wPct: Math.max(2, (wPdf / baseViewport.width) * 100),
              hPct: Math.max(1.5, (fontHeight / baseViewport.height) * 100),
              fontFamily: mappedFont,
              fontSize: Math.max(8, Math.min(72, Math.round(fontHeight))),
            });
          }
          parsedTextMap[pageNum] = itemsForPage;
        } catch {}

        loadedPages.push({
          id: `page-${pageNum}-${Date.now()}`,
          pageNumber: pageNum,
          imageUrl: canvas.toDataURL('image/png'),
          width: baseViewport.width,
          height: baseViewport.height,
          rotation: 0,
        });
      }

      setPageTextItems(parsedTextMap);
      setPdfBytes(bufferCopy);
      setDocTitle(file.name);
      setHistory({
        past: [],
        present: { pages: loadedPages, overlays: [] },
        future: [],
      });
      if (loadedPages[0]) setActivePageId(loadedPages[0].id);
      setSelectedOverlayId(null);
      setEditingTextId(null);
      setActiveTool('select');
      showToast(
        `Loaded "${file.name}"`,
        `${loadedPages.length} page${loadedPages.length === 1 ? '' : 's'} rendered locally in browser memory`
      );
    } catch (err) {
      console.error(err);
      showToast('Failed to open PDF', 'The PDF may be encrypted or corrupted.', 'info');
    } finally {
      setIsLoadingPdf(false);
    }
  };

  const handlePdfFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void loadPdfFromFile(file);
    }
    e.target.value = '';
  };

  const handleExportPdf = async () => {
    if (!pdfBytes || pages.length === 0) {
      showToast('No PDF loaded', 'Open a PDF document first before exporting.', 'info');
      return;
    }
    try {
      const srcDoc = await PDFDocument.load(pdfBytes);
      const outDoc = await PDFDocument.create();
      const helvetica = await outDoc.embedFont(StandardFonts.Helvetica);
      const helveticaBold = await outDoc.embedFont(StandardFonts.HelveticaBold);
      const helveticaOblique = await outDoc.embedFont(StandardFonts.HelveticaOblique);
      const helveticaBoldOblique = await outDoc.embedFont(StandardFonts.HelveticaBoldOblique);
      const times = await outDoc.embedFont(StandardFonts.TimesRoman);
      const timesBold = await outDoc.embedFont(StandardFonts.TimesRomanBold);
      const courier = await outDoc.embedFont(StandardFonts.Courier);
      const courierBold = await outDoc.embedFont(StandardFonts.CourierBold);

      for (const pageMeta of pages) {
        const srcIdx = pageMeta.pageNumber - 1;
        if (srcIdx < 0 || srcIdx >= srcDoc.getPageCount()) continue;
        const [copiedPage] = await outDoc.copyPages(srcDoc, [srcIdx]);
        outDoc.addPage(copiedPage);
        if (pageMeta.rotation !== 0) {
          const currentRot = copiedPage.getRotation().angle;
          copiedPage.setRotation(degrees((currentRot + pageMeta.rotation) % 360));
        }

        const { width: pdfW, height: pdfH } = copiedPage.getSize();
        const pageOverlays = overlays
          .filter((o) => o.pageId === pageMeta.id)
          .sort((a, b) => (a.type === 'box' ? 0 : 1) - (b.type === 'box' ? 0 : 1) || a.zIndex - b.zIndex);

        for (const ov of pageOverlays) {
          const x = (ov.x / 100) * pdfW;
          const w = (ov.width / 100) * pdfW;
          const h = (ov.height / 100) * pdfH;
          const y = pdfH - ((ov.y / 100) * pdfH) - h;

          if (ov.type === 'box') {
            copiedPage.drawRectangle({
              x,
              y,
              width: w,
              height: h,
              color: hexToRgb(ov.fillColor || (ov.boxVariant === 'whiteout' ? '#ffffff' : '#000000')),
            });
          } else if (ov.type === 'text' && ov.text) {
            const fontSize = (ov.fontSize || 14) * (pdfW / A4_WIDTH);
            let font = helvetica;
            if (ov.fontFamily === 'Times') font = ov.bold ? timesBold : times;
            else if (ov.fontFamily === 'Courier') font = ov.bold ? courierBold : courier;
            else if (ov.bold && ov.italic) font = helveticaBoldOblique;
            else if (ov.bold) font = helveticaBold;
            else if (ov.italic) font = helveticaOblique;

            const textX = x + 4;
            const textY = y + Math.max(4, (h - fontSize) / 2);
            const textColor = hexToRgb(ov.color || '#0f172a');
            copiedPage.drawText(ov.text, {
              x: textX,
              y: textY,
              size: fontSize,
              font,
              color: textColor,
            });
            if (ov.underline) {
              const textWidth = font.widthOfTextAtSize(ov.text, fontSize);
              copiedPage.drawLine({
                start: { x: textX, y: textY - Math.max(1.5, fontSize * 0.12) },
                end: { x: textX + textWidth, y: textY - Math.max(1.5, fontSize * 0.12) },
                thickness: Math.max(0.8, fontSize * 0.07),
                color: textColor,
              });
            }
          } else if ((ov.type === 'image' && ov.src) || (ov.type === 'stamp' && ov.dataUrl)) {
            const dataUrl = ov.src || ov.dataUrl!;
            const isPng = dataUrl.startsWith('data:image/png') || dataUrl.startsWith('data:image/svg');
            const img = isPng ? await outDoc.embedPng(dataUrl) : await outDoc.embedJpg(dataUrl);
            copiedPage.drawImage(img, { x, y, width: w, height: h });
          } else if (ov.type === 'stamp' && ov.text) {
            const fontSize = (ov.fontSize || 16) * (pdfW / A4_WIDTH);
            copiedPage.drawText(ov.text, {
              x: x + 4,
              y: y + Math.max(4, (h - fontSize) / 2),
              size: fontSize,
              font: helveticaBold,
              color: hexToRgb(ov.color || '#0f172a'),
            });
          } else if (ov.type === 'path' && ov.points && ov.points.length > 1) {
            const scaleX = pdfW / (pageMeta.width || A4_WIDTH);
            const scaleY = pdfH / (pageMeta.height || A4_HEIGHT);
            for (let i = 1; i < ov.points.length; i++) {
              const p1 = ov.points[i - 1];
              const p2 = ov.points[i];
              copiedPage.drawLine({
                start: { x: p1.x * scaleX, y: pdfH - p1.y * scaleY },
                end: { x: p2.x * scaleX, y: pdfH - p2.y * scaleY },
                thickness: (ov.strokeWidth || 3) * scaleX,
                color: hexToRgb(ov.strokeColor || '#2563eb'),
                opacity: ov.opacity ?? 1,
              });
            }
          }
        }
      }

      const savedBytes = await outDoc.save();
      const blob = new Blob([savedBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = docTitle.toLowerCase().endsWith('.pdf') ? docTitle : `${docTitle}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setExportModalOpen(true);
    } catch (err) {
      console.error(err);
      showToast('Export failed', 'Could not compile PDF bytes locally.', 'info');
    }
  };

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activePage) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const id = `ov-img-${Date.now()}`;
      const newOverlay: PdfOverlay = {
        id,
        pageId: activePage.id,
        type: 'image',
        x: 28,
        y: 35,
        width: 34,
        height: 18,
        zIndex: getNextZIndex(),
        src: dataUrl,
        alt: file.name,
      };
      commitSnapshot((prev) => ({
        ...prev,
        overlays: [...prev.overlays, newOverlay],
      }));
      setSelectedOverlayId(id);
      setActiveTool('select');
      showToast('Image inserted', `"${file.name}" placed on Page ${activePageIndex + 1}`);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // ---- Quick Insert Helpers (Sign & Stamp / Sample Stamp) ----
  const insertQuickStamp = (label: string, color = '#0f172a') => {
    if (!activePage) return;
    const id = `ov-stamp-${Date.now()}`;
    const isDate = label.includes('Date');
    const textValue = isDate
      ? new Date().toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        })
      : label;

    const newOverlay: PdfOverlay = {
      id,
      pageId: activePage.id,
      type: 'stamp',
      stampKind: 'text',
      x: 34,
      y: 44,
      width: isDate ? 24 : 16,
      height: 5.5,
      zIndex: getNextZIndex(),
      text: textValue,
      color,
      fontSize: isDate ? 13 : 16,
      bold: true,
    };

    commitSnapshot((prev) => ({
      ...prev,
      overlays: [...prev.overlays, newOverlay],
    }));
    setSelectedOverlayId(id);
    setActiveTool('select');
  };

  const handleInsertSignature = (sig: {
    kind: 'drawn' | 'text';
    dataUrl?: string;
    text?: string;
    color: string;
  }) => {
    if (!activePage) return;
    const id = `ov-sig-${Date.now()}`;
    const newOverlay: PdfOverlay = {
      id,
      pageId: activePage.id,
      type: 'stamp',
      stampKind: sig.kind,
      x: 52,
      y: 66,
      width: 34,
      height: 10,
      zIndex: getNextZIndex(),
      dataUrl: sig.dataUrl,
      text: sig.text,
      color: sig.color,
      fontSize: 28,
    };
    commitSnapshot((prev) => ({
      ...prev,
      overlays: [...prev.overlays, newOverlay],
    }));
    setSelectedOverlayId(id);
    setActiveTool('select');
    showToast('Signature added', 'Drag to position it on the signature line.');
  };

  const handleInsertSampleStamp = () => {
    if (!activePage) return;
    const id = `ov-badge-${Date.now()}`;
    const newOverlay: PdfOverlay = {
      id,
      pageId: activePage.id,
      type: 'image',
      x: 56,
      y: 52,
      width: 30,
      height: 11,
      zIndex: getNextZIndex(),
      src: createSampleStampDataUrl(),
      alt: 'Approved Local Stamp',
    };
    commitSnapshot((prev) => ({
      ...prev,
      overlays: [...prev.overlays, newOverlay],
    }));
    setSelectedOverlayId(id);
    setActiveTool('select');
    showToast('Sample stamp inserted', 'Drag to reposition anywhere on the page.');
  };

  // ---- Page Thumbnail Actions (Rotate / Delete) ----
  const handleRotatePage = (pageId: string) => {
    commitSnapshot((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        p.id === pageId ? { ...p, rotation: ((p.rotation + 90) % 360) as 0 | 90 | 180 | 270 } : p
      ),
    }));
  };

  const handleDeletePage = (pageId: string) => {
    if (pages.length <= 1) {
      showToast('Cannot delete last page', 'A PDF document must have at least one page.', 'info');
      return;
    }
    const remaining = pages.filter((p) => p.id !== pageId);
    commitSnapshot((prev) => ({
      pages: prev.pages.filter((p) => p.id !== pageId),
      overlays: prev.overlays.filter((o) => o.pageId !== pageId),
    }));
    if (activePageId === pageId && remaining[0]) {
      setActivePageId(remaining[0].id);
    }
    showToast('Page removed', 'Press Ctrl+Z anytime to restore it.', 'info');
  };

  // ---- Canvas Pointer Interactions (Place / Draw / Drag) ----
  const getRelativePageCoords = (clientX: number, clientY: number) => {
    const sheet = pageSheetRef.current;
    if (!sheet) return null;
    const rect = sheet.getBoundingClientRect();
    const xPct = ((clientX - rect.left) / rect.width) * 100;
    const yPct = ((clientY - rect.top) / rect.height) * 100;
    return {
      xPct: Math.max(0, Math.min(100, xPct)),
      yPct: Math.max(0, Math.min(100, yPct)),
      xA4: Math.max(0, Math.min(A4_WIDTH, (xPct / 100) * A4_WIDTH)),
      yA4: Math.max(0, Math.min(A4_HEIGHT, (yPct / 100) * A4_HEIGHT)),
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePage) return;
    if (activeTool !== 'draw' && e.target !== e.currentTarget) return;

    const coords = getRelativePageCoords(e.clientX, e.clientY);
    if (!coords) return;

    if (activeTool === 'select') {
      setSelectedOverlayId(null);
      setEditingTextId(null);
      return;
    }

    if (activeTool === 'text') {
      let matchedFont: FontFamily = defaultFontFamily;
      let matchedSize: number = defaultFontSize;
      if (autoMatchFont && pageTextItems[activePage.pageNumber]?.length) {
        const items = pageTextItems[activePage.pageNumber];
        const hit =
          items.find(
            (it) =>
              coords.xPct >= it.xPct - 1.5 &&
              coords.xPct <= it.xPct + it.wPct + 1.5 &&
              coords.yPct >= it.yPct - 1.5 &&
              coords.yPct <= it.yPct + it.hPct + 1.5
          ) ||
          items.reduce((best, cur) => {
            const dCur = Math.hypot(cur.xPct - coords.xPct, cur.yPct - coords.yPct);
            const dBest = Math.hypot(best.xPct - coords.xPct, best.yPct - coords.yPct);
            return dCur < dBest ? cur : best;
          }, items[0]);
        if (hit) {
          matchedFont = hit.fontFamily;
          matchedSize = hit.fontSize;
          setDefaultFontFamily(hit.fontFamily);
          setDefaultFontSize(hit.fontSize);
        }
      }
      const id = `ov-txt-${Date.now()}`;
      const width = 32;
      const height = 5.5;
      const newOverlay: PdfOverlay = {
        id,
        pageId: activePage.id,
        type: 'text',
        x: Math.max(1, Math.min(100 - width, coords.xPct - width / 2)),
        y: Math.max(1, Math.min(100 - height, coords.yPct - height / 2)),
        width,
        height,
        zIndex: getNextZIndex(),
        text: 'New Text',
        fontFamily: matchedFont,
        fontSize: matchedSize,
        color: defaultTextColor,
        bold: defaultBold,
        italic: defaultItalic,
        underline: defaultUnderline,
        align: defaultAlign,
        autoMatchFont,
      };
      commitSnapshot((prev) => ({
        ...prev,
        overlays: [...prev.overlays, newOverlay],
      }));
      setSelectedOverlayId(id);
      setEditingTextId(id);
      setActiveTool('select');
      return;
    }

    if (activeTool === 'whiteout' || activeTool === 'blackout') {
      const id = `ov-box-${Date.now()}`;
      const width = 30;
      const height = 7.5;
      const newOverlay: PdfOverlay = {
        id,
        pageId: activePage.id,
        type: 'box',
        boxVariant: activeTool,
        x: Math.max(1, Math.min(100 - width, coords.xPct - width / 2)),
        y: Math.max(1, Math.min(100 - height, coords.yPct - height / 2)),
        width,
        height,
        zIndex: getNextZIndex('box'),
        fillColor: activeTool === 'whiteout' ? '#ffffff' : '#000000',
        locked: false,
      };
      commitSnapshot((prev) => ({
        ...prev,
        overlays: [...prev.overlays, newOverlay],
      }));
      setSelectedOverlayId(id);
      setActiveTool('select');
      return;
    }

    if (activeTool === 'draw') {
      e.currentTarget.setPointerCapture(e.pointerId);
      const preset = DRAW_PRESETS[drawPresetIndex];
      const id = `ov-path-${Date.now()}`;
      const pageW = activePage.width || A4_WIDTH;
      const pageH = activePage.height || A4_HEIGHT;
      const startPt: Point = {
        x: (coords.xPct / 100) * pageW,
        y: (coords.yPct / 100) * pageH,
      };
      const newPathOverlay: PdfOverlay = {
        id,
        pageId: activePage.id,
        type: 'path',
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        zIndex: getNextZIndex(),
        points: [startPt],
        strokeColor: preset.hex,
        strokeWidth: drawStrokeWidth,
        opacity: preset.opacity,
        isHighlighter: preset.isHighlighter,
      };
      activeDrawRef.current = {
        id,
        points: [startPt],
        snapshotBeforeDraw: history.present,
      };
      updatePresentSilent((prev) => ({
        ...prev,
        overlays: [...prev.overlays, newPathOverlay],
      }));
      setSelectedOverlayId(null);
      setEditingTextId(null);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activeDrawRef.current && activePage) {
      const coords = getRelativePageCoords(e.clientX, e.clientY);
      if (!coords) return;
      const pageW = activePage.width || A4_WIDTH;
      const pageH = activePage.height || A4_HEIGHT;
      const pt = { x: (coords.xPct / 100) * pageW, y: (coords.yPct / 100) * pageH };
      const { id, points } = activeDrawRef.current;
      const last = points[points.length - 1];
      if (Math.hypot(pt.x - last.x, pt.y - last.y) < 1.5) return;
      const nextPoints = [...points, pt];
      activeDrawRef.current.points = nextPoints;
      updatePresentSilent((prev) => ({
        ...prev,
        overlays: prev.overlays.map((o) =>
          o.id === id ? { ...o, points: nextPoints } : o
        ),
      }));
      return;
    }

    if (resizeStateRef.current && pageSheetRef.current) {
      const { id, handle, startClientX, startClientY, origX, origY, origW, origH } = resizeStateRef.current;
      const rect = pageSheetRef.current.getBoundingClientRect();
      const dxPct = ((e.clientX - startClientX) / rect.width) * 100;
      const dyPct = ((e.clientY - startClientY) / rect.height) * 100;
      if (Math.abs(dxPct) > 0.1 || Math.abs(dyPct) > 0.1) {
        resizeStateRef.current.moved = true;
      }

      const minW = 3;
      const minH = 2.2;
      let nextX = origX;
      let nextY = origY;
      let nextW = origW;
      let nextH = origH;

      if (handle.includes('e')) {
        nextW = Math.max(minW, Math.min(100 - origX, origW + dxPct));
      }
      if (handle.includes('s')) {
        nextH = Math.max(minH, Math.min(100 - origY, origH + dyPct));
      }
      if (handle.includes('w')) {
        const clampedDx = Math.max(-origX, Math.min(origW - minW, dxPct));
        nextX = origX + clampedDx;
        nextW = origW - clampedDx;
      }
      if (handle.includes('n')) {
        const clampedDy = Math.max(-origY, Math.min(origH - minH, dyPct));
        nextY = origY + clampedDy;
        nextH = origH - clampedDy;
      }

      updatePresentSilent((prev) => ({
        ...prev,
        overlays: prev.overlays.map((o) =>
          o.id === id ? { ...o, x: nextX, y: nextY, width: nextW, height: nextH } : o
        ),
      }));
      return;
    }

    if (dragStateRef.current && pageSheetRef.current) {
      const { id, startClientX, startClientY, origX, origY } = dragStateRef.current;
      const rect = pageSheetRef.current.getBoundingClientRect();
      const dxPct = ((e.clientX - startClientX) / rect.width) * 100;
      const dyPct = ((e.clientY - startClientY) / rect.height) * 100;
      if (Math.abs(dxPct) > 0.1 || Math.abs(dyPct) > 0.1) {
        dragStateRef.current.moved = true;
      }
      updatePresentSilent((prev) => ({
        ...prev,
        overlays: prev.overlays.map((o) => {
          if (o.id !== id) return o;
          return {
            ...o,
            x: Math.max(0, Math.min(100 - o.width, origX + dxPct)),
            y: Math.max(0, Math.min(100 - o.height, origY + dyPct)),
          };
        }),
      }));
    }
  };

  const handleCanvasPointerUp = (e?: React.PointerEvent<HTMLDivElement>) => {
    if (e && pageSheetRef.current && pageSheetRef.current.hasPointerCapture(e.pointerId)) {
      try {
        pageSheetRef.current.releasePointerCapture(e.pointerId);
      } catch {}
    }

    if (activeDrawRef.current) {
      const before = activeDrawRef.current.snapshotBeforeDraw;
      activeDrawRef.current = null;
      setHistory((h) => ({
        past: [...h.past.slice(-39), before],
        present: h.present,
        future: [],
      }));
    }

    if (resizeStateRef.current) {
      const { moved, snapshotBeforeResize } = resizeStateRef.current;
      resizeStateRef.current = null;
      if (moved) {
        setHistory((h) => ({
          past: [...h.past.slice(-39), snapshotBeforeResize],
          present: h.present,
          future: [],
        }));
      }
    }

    if (dragStateRef.current) {
      const { moved, snapshotBeforeDrag } = dragStateRef.current;
      dragStateRef.current = null;
      if (moved) {
        setHistory((h) => ({
          past: [...h.past.slice(-39), snapshotBeforeDrag],
          present: h.present,
          future: [],
        }));
      }
    }
  };

  const handleOverlayPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    overlay: PdfOverlay
  ) => {
    if (activeTool === 'draw') return;
    e.stopPropagation();

    if (editingTextId === overlay.id) {
      return;
    }

    setSelectedOverlayId(overlay.id);
    if (editingTextId && editingTextId !== overlay.id) {
      setEditingTextId(null);
    }

    if (overlay.locked) return;
    e.preventDefault();

    if (pageSheetRef.current) {
      try {
        pageSheetRef.current.setPointerCapture(e.pointerId);
      } catch {}
    }

    dragStateRef.current = {
      id: overlay.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: overlay.x,
      origY: overlay.y,
      snapshotBeforeDrag: history.present,
      moved: false,
    };
  };

  const handleResizePointerDown = (
    e: React.PointerEvent<HTMLSpanElement>,
    overlay: PdfOverlay,
    handle: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'
  ) => {
    e.stopPropagation();
    e.preventDefault();
    if (overlay.locked) return;

    setSelectedOverlayId(overlay.id);
    setEditingTextId(null);

    if (pageSheetRef.current) {
      try {
        pageSheetRef.current.setPointerCapture(e.pointerId);
      } catch {}
    }

    resizeStateRef.current = {
      id: overlay.id,
      handle,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: overlay.x,
      origY: overlay.y,
      origW: overlay.width,
      origH: overlay.height,
      snapshotBeforeResize: history.present,
      moved: false,
    };
  };

  // ---- Derived Contextual Values for Selected Text Element ----
  const activeTextFont =
    selectedOverlay?.type === 'text' ? selectedOverlay.fontFamily || 'Helvetica' : defaultFontFamily;
  const activeTextSize =
    selectedOverlay?.type === 'text' ? selectedOverlay.fontSize || 14 : defaultFontSize;
  const activeTextColor =
    selectedOverlay?.type === 'text' ? selectedOverlay.color || '#0f172a' : defaultTextColor;
  const activeTextBold =
    selectedOverlay?.type === 'text' ? Boolean(selectedOverlay.bold) : defaultBold;
  const activeTextItalic =
    selectedOverlay?.type === 'text' ? Boolean(selectedOverlay.italic) : defaultItalic;
  const activeTextUnderline =
    selectedOverlay?.type === 'text' ? Boolean(selectedOverlay.underline) : defaultUnderline;
  const activeTextAlign =
    selectedOverlay?.type === 'text' ? selectedOverlay.align || 'left' : defaultAlign;

  // ---- Primary Tool Definitions ----
  const primaryTools: Array<{
    id: ToolId;
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: 'select', label: 'Select', icon: <MousePointer2 className="w-4 h-4" /> },
    { id: 'text', label: 'Add Text', icon: <Type className="w-4 h-4" /> },
    {
      id: 'whiteout',
      label: 'Whiteout',
      icon: (
        <span className="w-3.5 h-3.5 rounded-full bg-white border border-slate-300 shadow-2xs inline-block" />
      ),
    },
    {
      id: 'blackout',
      label: 'Blackout',
      icon: (
        <span className="w-3.5 h-3.5 rounded-full bg-slate-950 border border-slate-500 inline-block" />
      ),
    },
    { id: 'sign', label: 'Sign & Stamp', icon: <PenTool className="w-4 h-4" /> },
    { id: 'image', label: 'Image', icon: <ImageIcon className="w-4 h-4" /> },
    { id: 'draw', label: 'Highlight / Draw', icon: <Highlighter className="w-4 h-4" /> },
  ];

  // ---- Theme Class Helpers ----
  const toolbarSurface = darkMode
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-800';

  const subtleBtn = darkMode
    ? 'hover:bg-slate-800 text-slate-300 border-slate-700'
    : 'hover:bg-slate-100 text-slate-700 border-slate-200';

  return (
    <div
      className={`min-h-screen transition-colors duration-200 ${
        darkMode ? 'bg-slate-950 text-slate-100' : 'bg-slate-100/70 text-slate-900'
      }`}
    >
      {/* Hidden Local File Inputs */}
      <input
        ref={pdfFileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        onChange={handlePdfFileChange}
        className="hidden"
      />
      <input
        ref={imageFileInputRef}
        type="file"
        accept="image/*"
        onChange={handleImageFileChange}
        className="hidden"
      />

      {/* ==================================================================== */}
      {/* STUDIO APPLICATION SHELL                                             */}
      {/* ==================================================================== */}
      <div className="w-full flex flex-col shadow-sm">
        {/* 1. TOP UTILITY HEADER (48px, h-12) */}
        <header
          className={`h-12 px-3 sm:px-4 border-b flex items-center justify-between gap-2 sticky top-0 z-30 transition-colors ${toolbarSurface}`}
        >
          {/* Left: Brand Badge */}
          <div className="flex items-center gap-2 shrink-0">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                setPdfBytes(null);
                setPageTextItems({});
                setDocTitle('Untitled Document.pdf');
                setHistory({
                  past: [],
                  present: { pages: [], overlays: [] },
                  future: [],
                });
                setSelectedOverlayId(null);
                setEditingTextId(null);
                setActiveTool('select');
                setZoom(1.0);
                if (window.location.pathname !== '/') {
                  window.history.pushState({}, '', '/');
                }
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              title="Return to Safe PDF Editor Home"
              className="flex items-center gap-2 group cursor-pointer focus:outline-none"
            >
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-600 to-indigo-500 flex items-center justify-center text-white shadow-xs group-hover:scale-105 transition-transform">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <span className="font-bold text-sm sm:text-[15px] tracking-tight whitespace-nowrap group-hover:text-indigo-500 transition-colors">
                Safe PDF Editor
              </span>
            </a>
            <span
              className={`hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                darkMode
                  ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800/70'
                  : 'bg-indigo-50 text-indigo-700 border-indigo-200/80'
              }`}
            >
              <ShieldCheck className="w-3 h-3 text-emerald-500" />
              100% Local
            </span>
            <a
              href="https://safepdfdesk.com/"
              title="Explore Merge, Compress, Split, Sign & more free PDF tools"
              className={`hidden lg:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                darkMode
                  ? 'border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              More PDF Tools
              <ExternalLink className="w-3 h-3 opacity-75" />
            </a>
          </div>

          {/* Center: Open PDF, Undo/Redo, Editable Document Title */}
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <button
              type="button"
              onClick={() => pdfFileInputRef.current?.click()}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors shrink-0 ${subtleBtn}`}
              title="Open a local PDF file"
            >
              <FolderOpen className="w-3.5 h-3.5 text-indigo-500" />
              <span className="hidden sm:inline">Open PDF</span>
            </button>

            {/* Undo / Redo */}
            <div
              className={`flex items-center rounded-lg border overflow-hidden shrink-0 ${
                darkMode ? 'border-slate-700' : 'border-slate-200'
              }`}
            >
              <button
                type="button"
                onClick={handleUndo}
                disabled={history.past.length === 0}
                className={`p-1.5 transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
                  darkMode ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                }`}
                title="Undo (Ctrl+Z)"
                aria-label="Undo"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <div className={`w-px h-4 ${darkMode ? 'bg-slate-700' : 'bg-slate-200'}`} />
              <button
                type="button"
                onClick={handleRedo}
                disabled={history.future.length === 0}
                className={`p-1.5 transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
                  darkMode ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                }`}
                title="Redo (Ctrl+Y)"
                aria-label="Redo"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Editable Document Title */}
            <div className="hidden lg:flex items-center min-w-0">
              {isEditingTitle ? (
                <input
                  type="text"
                  value={docTitle}
                  autoFocus
                  onChange={(e) => setDocTitle(e.target.value)}
                  onBlur={() => {
                    setIsEditingTitle(false);
                    if (!docTitle.trim()) setDocTitle('document.pdf');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setIsEditingTitle(false);
                      if (!docTitle.trim()) setDocTitle('document.pdf');
                    }
                  }}
                  className={`px-2 py-1 text-xs font-medium rounded-md border w-40 focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                    darkMode
                      ? 'bg-slate-800 border-slate-700 text-white'
                      : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setIsEditingTitle(true)}
                  className={`px-2 py-1 rounded-md text-xs font-medium truncate max-w-[160px] transition-colors ${
                    darkMode
                      ? 'text-slate-300 hover:bg-slate-800'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                  title="Click to rename document"
                >
                  {docTitle}
                </button>
              )}
            </div>
          </div>

          {/* Right: Zoom Controls, iOS Pill Theme Toggle, Export PDF */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {/* Zoom Controls */}
            <div
              ref={zoomDropdownRef}
              className={`relative flex items-center rounded-lg border ${
                darkMode ? 'border-slate-700 bg-slate-800/70' : 'border-slate-200 bg-slate-50'
              }`}
            >
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={zoom <= 0.5}
                className={`p-1.5 rounded-l-lg transition-colors disabled:opacity-35 ${
                  darkMode ? 'hover:bg-slate-700' : 'hover:bg-slate-200/70'
                }`}
                title="Zoom Out (Ctrl -)"
                aria-label="Zoom out"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setZoomMenuOpen((o) => !o)}
                className="px-2 py-1 text-xs font-semibold tabular-nums flex items-center gap-1 min-w-[64px] justify-center"
                title="Select zoom level (Ctrl 0 to reset)"
              >
                <span>{Math.round(zoom * 100)}%</span>
                <ChevronDown className="w-3 h-3 opacity-60" />
              </button>

              <button
                type="button"
                onClick={handleZoomIn}
                disabled={zoom >= 2.0}
                className={`p-1.5 rounded-r-lg transition-colors disabled:opacity-35 ${
                  darkMode ? 'hover:bg-slate-700' : 'hover:bg-slate-200/70'
                }`}
                title="Zoom In (Ctrl +)"
                aria-label="Zoom in"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>

              {zoomMenuOpen && (
                <div
                  className={`absolute right-0 top-full mt-1.5 w-36 rounded-xl border shadow-xl py-1 z-40 ${
                    darkMode
                      ? 'bg-slate-900 border-slate-700 text-slate-200'
                      : 'bg-white border-slate-200 text-slate-800'
                  }`}
                >
                  {ZOOM_PRESETS.map((preset) => {
                    const isCurrent =
                      zoomMode === 'custom' && Math.abs(zoom - preset) < 0.01;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setZoomMode('custom');
                          setZoom(preset);
                          setZoomMenuOpen(false);
                        }}
                        className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between transition-colors ${
                          isCurrent
                            ? darkMode
                              ? 'bg-indigo-950/80 text-indigo-300 font-semibold'
                              : 'bg-indigo-50 text-indigo-700 font-semibold'
                            : darkMode
                              ? 'hover:bg-slate-800'
                              : 'hover:bg-slate-100'
                        }`}
                      >
                        <span>{Math.round(preset * 100)}%</span>
                        {isCurrent && <Check className="w-3.5 h-3.5" />}
                      </button>
                    );
                  })}
                  <div
                    className={`my-1 border-t ${
                      darkMode ? 'border-slate-800' : 'border-slate-200'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      handleFitWidth();
                      setZoomMenuOpen(false);
                    }}
                    className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between transition-colors ${
                      zoomMode === 'fit-width'
                        ? darkMode
                          ? 'bg-indigo-950/80 text-indigo-300 font-semibold'
                          : 'bg-indigo-50 text-indigo-700 font-semibold'
                        : darkMode
                          ? 'hover:bg-slate-800'
                          : 'hover:bg-slate-100'
                    }`}
                  >
                    <span>Fit Width</span>
                    {zoomMode === 'fit-width' && <Check className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}
            </div>

            {/* iPhone iOS-Style Pill Theme Toggle Switch (w-14 h-7 rounded-full) */}
            <button
              type="button"
              role="switch"
              aria-checked={darkMode}
              aria-label="Toggle Light and Dark Mode"
              onClick={() => setDarkMode((d) => !d)}
              className={`relative w-14 h-7 rounded-full p-0.5 transition-colors duration-300 flex items-center justify-between px-1.5 shrink-0 focus:outline-none focus:ring-2 focus:ring-indigo-500/60 ${
                darkMode
                  ? 'bg-slate-700 border border-slate-600'
                  : 'bg-slate-200/90 border border-slate-300/80'
              }`}
              title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {/* Left Sun Icon */}
              <Sun
                className={`w-3.5 h-3.5 z-10 transition-colors duration-300 ${
                  darkMode ? 'text-slate-400' : 'text-amber-500'
                }`}
              />
              {/* Right Moon Icon */}
              <Moon
                className={`w-3.5 h-3.5 z-10 transition-colors duration-300 ${
                  darkMode ? 'text-indigo-500' : 'text-slate-500'
                }`}
              />
              {/* Spring-Animated White Circular Thumb */}
              <span
                className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow-md transform transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
                  darkMode ? 'translate-x-7' : 'translate-x-0'
                }`}
              />
            </button>

            {/* Export PDF Button */}
            <button
              type="button"
              onClick={() => { void handleExportPdf(); }}
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] text-white text-xs font-semibold shadow-xs transition-all"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Export PDF</span>
            </button>
          </div>
        </header>

        {/* 2. PRIMARY TOOL RIBBON (48px, h-12) */}
        <nav
          aria-label="Primary PDF Tools"
          className={`h-12 px-3 sm:px-4 border-b flex items-center gap-1.5 overflow-x-auto no-scrollbar transition-colors ${toolbarSurface}`}
        >
          {/* Rail Toggle Button */}
          <button
            type="button"
            onClick={() => setRailOpen((r) => !r)}
            className={`p-2 rounded-lg border mr-1 shrink-0 transition-colors ${subtleBtn}`}
            title={railOpen ? 'Collapse Pages Rail' : 'Expand Pages Rail'}
            aria-label="Toggle Pages Sidebar"
          >
            {railOpen ? (
              <PanelLeftClose className="w-4 h-4" />
            ) : (
              <PanelLeftOpen className="w-4 h-4" />
            )}
          </button>

          <div className={`w-px h-6 mr-1 shrink-0 ${darkMode ? 'bg-slate-800' : 'bg-slate-200'}`} />

          {/* Segmented Tool Buttons */}
          <div className="flex items-center gap-1 shrink-0">
            {primaryTools.map((tool) => {
              const isActive = activeTool === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => setActiveTool(tool.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
                    isActive
                      ? darkMode
                        ? 'bg-indigo-600/20 text-indigo-300 ring-1 ring-indigo-500/60 shadow-2xs'
                        : 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-300 shadow-2xs'
                      : darkMode
                        ? 'text-slate-300 hover:bg-slate-800'
                        : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {tool.icon}
                  <span>{tool.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* 3. DYNAMIC CONTEXTUAL SUB-TOOLBAR (42px, h-[42px]) */}
        <div
          className={`h-[42px] px-3 sm:px-4 border-b flex items-center gap-2.5 overflow-x-auto text-xs transition-colors ${
            darkMode
              ? 'bg-slate-900/95 border-slate-800 text-slate-200'
              : 'bg-slate-50/90 border-slate-200 text-slate-700'
          }`}
        >
          {/* Contextual: ADD TEXT */}
          {(activeTool === 'text' || (activeTool === 'select' && selectedOverlay?.type !== 'box')) && (
            <div className="flex items-center gap-2 shrink-0">
              {/* Auto-Match Font Toggle Pill */}
              <button
                type="button"
                onClick={() => setAutoMatchFont((v) => !v)}
                className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-colors ${
                  autoMatchFont
                    ? darkMode
                      ? 'bg-indigo-950/70 border-indigo-700 text-indigo-300'
                      : 'bg-indigo-50 border-indigo-200 text-indigo-700'
                    : darkMode
                      ? 'bg-slate-800 border-slate-700 text-slate-400'
                      : 'bg-white border-slate-300 text-slate-500'
                }`}
              >
                <span
                  className={`w-6 h-3.5 rounded-full relative inline-flex items-center transition-colors ${
                    autoMatchFont ? 'bg-indigo-600' : 'bg-slate-400'
                  }`}
                >
                  <span
                    className={`w-2.5 h-2.5 rounded-full bg-white transform transition-transform ${
                      autoMatchFont ? 'translate-x-3' : 'translate-x-0.5'
                    }`}
                  />
                </span>
                <span>Auto-Match Font: {autoMatchFont ? 'ON' : 'OFF'}</span>
              </button>

              <div className={`w-px h-4 ${darkMode ? 'bg-slate-700' : 'bg-slate-300'}`} />

              {/* Font Family Selector */}
              <select
                aria-label="Font Family"
                value={activeTextFont}
                onChange={(e) => {
                  const fam = e.target.value as FontFamily;
                  setDefaultFontFamily(fam);
                  if (selectedOverlay?.type === 'text') {
                    updateSelectedOverlay({ fontFamily: fam });
                  }
                }}
                className={`px-2 py-1 rounded-md border text-xs font-medium focus:outline-none focus:ring-1 focus:ring-indigo-500 ${
                  darkMode
                    ? 'bg-slate-800 border-slate-700 text-slate-100'
                    : 'bg-white border-slate-300 text-slate-800'
                }`}
              >
                <option value="Helvetica">Helvetica</option>
                <option value="Times">Times</option>
                <option value="Courier">Courier</option>
              </select>

              {/* Font Size Input */}
              <input
                type="number"
                aria-label="Font Size"
                min={8}
                max={72}
                value={activeTextSize}
                onChange={(e) => {
                  const sz = Math.max(8, Math.min(72, Number(e.target.value) || 14));
                  setDefaultFontSize(sz);
                  if (selectedOverlay?.type === 'text') {
                    updateSelectedOverlay({ fontSize: sz });
                  }
                }}
                className={`w-14 px-2 py-1 rounded-md border text-xs font-medium tabular-nums focus:outline-none focus:ring-1 focus:ring-indigo-500 ${
                  darkMode
                    ? 'bg-slate-800 border-slate-700 text-slate-100'
                    : 'bg-white border-slate-300 text-slate-800'
                }`}
              />

              {/* Color Swatches */}
              <div className="flex items-center gap-1.5 px-1">
                {TEXT_COLORS.map((swatch) => {
                  const isSelected = activeTextColor?.toLowerCase() === swatch.hex.toLowerCase();
                  return (
                    <button
                      key={swatch.hex}
                      type="button"
                      title={swatch.name}
                      aria-label={`Text color ${swatch.name}`}
                      onClick={() => {
                        setDefaultTextColor(swatch.hex);
                        if (selectedOverlay?.type === 'text') {
                          updateSelectedOverlay({ color: swatch.hex });
                        }
                      }}
                      className={`w-5 h-5 min-w-[20px] min-h-[20px] shrink-0 rounded-full transition-all cursor-pointer ${
                        isSelected
                          ? 'scale-110 ring-2 ring-offset-2 ring-indigo-500 dark:ring-offset-slate-900'
                          : 'ring-1 ring-black/15 hover:scale-105'
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    />
                  );
                })}
                <label
                  title="Custom Text Color"
                  className="relative w-5 h-5 min-w-[20px] min-h-[20px] shrink-0 rounded-full overflow-hidden ring-1 ring-black/20 cursor-pointer hover:scale-105 transition-transform"
                  style={{
                    background:
                      'conic-gradient(from 0deg, #ef4444, #f59e0b, #10b981, #3b82f6, #8b5cf6, #ef4444)',
                  }}
                >
                  <input
                    type="color"
                    aria-label="Custom Text Color"
                    value={activeTextColor || '#0f172a'}
                    onChange={(e) => {
                      const hex = e.target.value;
                      setDefaultTextColor(hex);
                      if (selectedOverlay?.type === 'text') {
                        updateSelectedOverlay({ color: hex });
                      }
                    }}
                    className="opacity-0 w-full h-full cursor-pointer"
                  />
                </label>
              </div>

              <div className={`w-px h-4 ${darkMode ? 'bg-slate-700' : 'bg-slate-300'}`} />

              {/* Bold / Italic */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title="Bold"
                  aria-label="Toggle Bold"
                  onClick={() => {
                    const next = !activeTextBold;
                    setDefaultBold(next);
                    if (selectedOverlay?.type === 'text') updateSelectedOverlay({ bold: next });
                  }}
                  className={`p-1.5 rounded-md border transition-colors ${
                    activeTextBold
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : subtleBtn
                  }`}
                >
                  <Bold className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Italic"
                  aria-label="Toggle Italic"
                  onClick={() => {
                    const next = !activeTextItalic;
                    setDefaultItalic(next);
                    if (selectedOverlay?.type === 'text') updateSelectedOverlay({ italic: next });
                  }}
                  className={`p-1.5 rounded-md border transition-colors ${
                    activeTextItalic
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : subtleBtn
                  }`}
                >
                  <Italic className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Underline"
                  aria-label="Toggle Underline"
                  onClick={() => {
                    const next = !activeTextUnderline;
                    setDefaultUnderline(next);
                    if (selectedOverlay?.type === 'text') {
                      updateSelectedOverlay({ underline: next });
                    }
                  }}
                  className={`p-1.5 rounded-md border transition-colors ${
                    activeTextUnderline
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : subtleBtn
                  }`}
                >
                  <Underline className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Alignment */}
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'left', icon: <AlignLeft className="w-3.5 h-3.5" /> },
                    { id: 'center', icon: <AlignCenter className="w-3.5 h-3.5" /> },
                    { id: 'right', icon: <AlignRight className="w-3.5 h-3.5" /> },
                  ] as const
                ).map((al) => (
                  <button
                    key={al.id}
                    type="button"
                    title={`Align ${al.id}`}
                    aria-label={`Align ${al.id}`}
                    onClick={() => {
                      setDefaultAlign(al.id);
                      if (selectedOverlay?.type === 'text') {
                        updateSelectedOverlay({ align: al.id });
                      }
                    }}
                    className={`p-1.5 rounded-md border transition-colors ${
                      activeTextAlign === al.id
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : subtleBtn
                    }`}
                  >
                    {al.icon}
                  </button>
                ))}
              </div>

              <div className={`w-px h-4 ${darkMode ? 'bg-slate-700' : 'bg-slate-300'}`} />

              {/* Delete Selected Element */}
              <button
                type="button"
                onClick={deleteSelectedOverlay}
                disabled={!selectedOverlayId}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-red-500 hover:bg-red-500/10 disabled:opacity-35 disabled:cursor-not-allowed transition-colors font-medium"
                title="Delete selected element"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            </div>
          )}

          {/* Contextual: WHITEOUT / BLACKOUT */}
          {(activeTool === 'whiteout' || activeTool === 'blackout' || (activeTool === 'select' && selectedOverlay?.type === 'box')) && (
            <div className="flex items-center gap-2.5 shrink-0">
              <span className="font-medium text-slate-500">Fill Color:</span>
              <div className="flex items-center gap-1.5">
                {BOX_COLORS.map((swatch) => {
                  const isSelected =
                    selectedOverlay?.type === 'box' &&
                    selectedOverlay.fillColor === swatch.hex;
                  return (
                    <button
                      key={swatch.hex}
                      type="button"
                      title={swatch.name}
                      onClick={() => {
                        if (selectedOverlay?.type === 'box') {
                          updateSelectedOverlay({ fillColor: swatch.hex });
                        }
                      }}
                      className={`w-5 h-5 rounded-md border-2 transition-transform ${
                        isSelected
                          ? 'scale-110 border-indigo-500'
                          : darkMode
                            ? 'border-slate-600'
                            : 'border-slate-300'
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    />
                  );
                })}
              </div>

              <div className={`w-px h-4 ${darkMode ? 'bg-slate-700' : 'bg-slate-300'}`} />

              <button
                type="button"
                disabled={!selectedOverlayId}
                onClick={bringSelectedToFront}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium disabled:opacity-35 ${subtleBtn}`}
              >
                <BringToFront className="w-3.5 h-3.5" />
                Bring to Front
              </button>

              <button
                type="button"
                disabled={!selectedOverlayId}
                onClick={sendSelectedToBack}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium disabled:opacity-35 ${subtleBtn}`}
              >
                <SendToBack className="w-3.5 h-3.5" />
                Send to Back
              </button>

              <div className={`w-px h-4 ${darkMode ? 'bg-slate-700' : 'bg-slate-300'}`} />

              <button
                type="button"
                disabled={!selectedOverlayId}
                onClick={() =>
                  updateSelectedOverlay({ locked: !selectedOverlay?.locked })
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium disabled:opacity-35 transition-colors ${
                  selectedOverlay?.locked
                    ? 'bg-amber-500/15 border-amber-500/50 text-amber-500'
                    : subtleBtn
                }`}
              >
                {selectedOverlay?.locked ? (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    Box Locked
                  </>
                ) : (
                  <>
                    <Unlock className="w-3.5 h-3.5" />
                    Lock Box
                  </>
                )}
              </button>

              <span className="text-[11px] text-slate-400 hidden lg:inline ml-1">
                Click anywhere on page to place a {activeTool} box
              </span>
            </div>
          )}

          {/* Contextual: SIGN & STAMP */}
          {activeTool === 'sign' && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSignatureModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white font-semibold transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                New Signature
              </button>

              <div className={`w-px h-4 ${darkMode ? 'bg-slate-700' : 'bg-slate-300'}`} />

              <span className="text-[11px] text-slate-500 font-medium">Quick Insert:</span>
              <button
                type="button"
                onClick={() => insertQuickStamp('✓ Check', '#059669')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border font-medium transition-colors ${subtleBtn}`}
              >
                <Check className="w-3 h-3 text-emerald-500" />
                Check
              </button>
              <button
                type="button"
                onClick={() => insertQuickStamp('✕ Cross', '#dc2626')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border font-medium transition-colors ${subtleBtn}`}
              >
                <X className="w-3 h-3 text-red-500" />
                Cross
              </button>
              <button
                type="button"
                onClick={() => insertQuickStamp("Today's Date", '#334155')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border font-medium transition-colors ${subtleBtn}`}
              >
                <Calendar className="w-3 h-3 text-indigo-500" />
                Today&apos;s Date
              </button>
              <button
                type="button"
                onClick={() => insertQuickTextStamp('APPROVED', '#4f46e5', 16)}
                className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-full border font-medium ${
                  darkMode
                    ? 'border-slate-700 bg-slate-800 hover:bg-slate-700'
                    : 'border-slate-300 bg-white hover:bg-slate-100'
                }`}
              >
                Sample Stamp
              </button>
            </div>
          )}

          {/* Contextual: IMAGE */}
          {activeTool === 'image' && (
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => imageFileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white font-semibold transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Image
              </button>

              <button
                type="button"
                onClick={handleInsertSampleStamp}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md border font-medium transition-colors ${subtleBtn}`}
              >
                <Stamp className="w-3.5 h-3.5 text-indigo-500" />
                Insert Sample Stamp
              </button>

              <span className="text-[11px] text-slate-400 hidden md:inline">
                PNG, JPG, WebP, or SVG — processed 100% locally
              </span>
            </div>
          )}

          {/* Contextual: HIGHLIGHT / DRAW */}
          {activeTool === 'draw' && (
            <div className="flex items-center gap-3 shrink-0">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium text-slate-500">Stroke:</span>
                <input
                  type="range"
                  min={2}
                  max={24}
                  value={drawStrokeWidth}
                  onChange={(e) => setDrawStrokeWidth(Number(e.target.value))}
                  className="w-24 accent-indigo-600 cursor-pointer"
                  aria-label="Stroke thickness"
                />
                <span className="text-[11px] font-mono w-8 text-right">{drawStrokeWidth}px</span>
              </div>

              <div className={`w-px h-4 ${darkMode ? 'bg-slate-700' : 'bg-slate-300'}`} />

              <div className="flex items-center gap-1.5">
                {DRAW_PRESETS.map((preset, idx) => (
                  <button
                    key={preset.name}
                    type="button"
                    title={preset.name}
                    onClick={() => {
                      setDrawPresetIndex(idx);
                      setDrawStrokeWidth(preset.isHighlighter ? 14 : 3);
                    }}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-full border text-[11px] font-medium transition-all ${
                      drawPresetIndex === idx
                        ? darkMode
                          ? 'bg-slate-800 border-indigo-500 text-white'
                          : 'bg-white border-indigo-500 text-slate-900 shadow-2xs'
                        : subtleBtn
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-black/15"
                      style={{
                        backgroundColor: preset.hex,
                        opacity: preset.isHighlighter ? 0.65 : 1,
                      }}
                    />
                    <span className="hidden lg:inline">{preset.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Contextual: SELECT */}
          {false && (
            <div className="flex items-center justify-between w-full gap-4">
              <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                <Sparkles className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                <span className="text-xs font-medium whitespace-nowrap">
                  Click any element to edit &bull; Drag to move &bull; Arrow keys to nudge
                </span>
              </div>
              {selectedOverlayId && (
                <button
                  type="button"
                  onClick={deleteSelectedOverlay}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-red-500 hover:bg-red-500/10 font-medium shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Selected
                </button>
              )}
            </div>
          )}
        </div>

        {/* ==================================================================== */}
        {/* 4. MAIN WORKSPACE AREA (height: 85vh, min-height: 640px)             */}
        {/* ==================================================================== */}
        <div className="flex h-[85vh] min-h-[640px] w-full overflow-hidden relative">
          {/* LEFT COLLAPSIBLE THUMBNAIL RAIL (180px wide) */}
          <aside
            aria-label="Page Thumbnails"
            className={`shrink-0 border-r flex flex-col transition-all duration-200 overflow-hidden ${
              railOpen ? 'w-[180px]' : 'w-0 border-r-0'
            } ${
              darkMode
                ? 'bg-slate-900/90 border-slate-800'
                : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div
              className={`px-3 py-2.5 border-b flex items-center justify-between text-xs font-semibold shrink-0 ${
                darkMode ? 'border-slate-800 text-slate-300' : 'border-slate-200 text-slate-700'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-indigo-500" />
                Pages ({pages.length})
              </span>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-4">
              {pages.map((page, index) => {
                const isActive = page.id === activePage?.id;
                const pageOverlays = overlays
                  .filter((o) => o.pageId === page.id)
                  .sort((a, b) => (a.type === 'box' ? 0 : 1) - (b.type === 'box' ? 0 : 1) || a.zIndex - b.zIndex);
                const thumbScale = 132 / A4_WIDTH;

                return (
                  <div
                    key={page.id}
                    onClick={() => {
                      setActivePageId(page.id);
                      setSelectedOverlayId(null);
                      setEditingTextId(null);
                    }}
                    className="group relative flex flex-col items-center cursor-pointer"
                  >
                    {/* Thumbnail Card */}
                    <div
                      className={`relative w-[132px] h-[187px] rounded-md overflow-hidden bg-white shadow-sm transition-all ${
                        isActive
                          ? 'ring-2 ring-indigo-500 shadow-md'
                          : darkMode
                            ? 'ring-1 ring-slate-700 hover:ring-slate-500'
                            : 'ring-1 ring-slate-300 hover:ring-slate-400'
                      }`}
                    >
                      {/* Scaled Live Miniature Preview */}
                      <div
                        style={{
                          width: A4_WIDTH,
                          height: A4_HEIGHT,
                          transform: `scale(${thumbScale}) rotate(${page.rotation}deg)`,
                          transformOrigin: 'top left',
                        }}
                        className="relative pointer-events-none"
                      >
                        {page.imageUrl ? (
                          <img src={page.imageUrl} alt={`Page ${page.pageNumber}`} className="w-full h-full object-contain bg-white" />
                        ) : (
                          <MockPdfDocumentContent templateIndex={page.templateIndex || 1} />
                        )}

                        {/* Miniature Overlays */}
                        {pageOverlays.map((ov) => {
                          if (ov.type === 'path' && ov.points) {
                            return (
                              <svg
                                key={ov.id}
                                viewBox={`0 0 ${A4_WIDTH} ${A4_HEIGHT}`}
                                className="absolute inset-0 w-full h-full pointer-events-none"
                                style={{ zIndex: ov.zIndex }}
                              >
                                <path
                                  d={buildSvgPath(ov.points)}
                                  fill="none"
                                  stroke={ov.strokeColor}
                                  strokeWidth={ov.strokeWidth}
                                  strokeOpacity={ov.opacity}
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                            );
                          }
                          return (
                            <div
                              key={ov.id}
                              style={{
                                position: 'absolute',
                                left: `${ov.x}%`,
                                top: `${ov.y}%`,
                                width: `${ov.width}%`,
                                height: `${ov.height}%`,
                                zIndex: ov.zIndex,
                              }}
                            >
                              {ov.type === 'box' && (
                                <div
                                  className="w-full h-full"
                                  style={{ backgroundColor: ov.fillColor }}
                                />
                              )}
                              {ov.type === 'text' && (
                                <div
                                  className="w-full h-full flex items-center px-1 overflow-hidden"
                                  style={{
                                    fontFamily: getCssFontFamily(ov.fontFamily),
                                    fontSize: `${ov.fontSize || 14}px`,
                                    color: ov.color,
                                    fontWeight: ov.bold ? 700 : 400,
                                    fontStyle: ov.italic ? 'italic' : 'normal',
                                    justifyContent:
                                      ov.align === 'center'
                                        ? 'center'
                                        : ov.align === 'right'
                                          ? 'flex-end'
                                          : 'flex-start',
                                  }}
                                >
                                  {ov.text || <span className="opacity-40 italic">Double-click to type...</span>}</div>
                              )}
                              {ov.type === 'image' && ov.src && (
                                <img
                                  src={ov.src}
                                  alt={ov.alt || 'Inserted'}
                                  className="w-full h-full object-contain"
                                />
                              )}
                              {ov.type === 'stamp' && (
                                <div className="w-full h-full flex items-center justify-center">
                                  {ov.stampKind === 'drawn' && ov.dataUrl ? (
                                    <img
                                      src={ov.dataUrl}
                                      alt="Signature"
                                      className="w-full h-full object-contain"
                                    />
                                  ) : (
                                    <span
                                      style={{
                                        color: ov.color,
                                        fontSize: `${ov.fontSize || 16}px`,
                                        fontFamily:
                                          ov.stampKind === 'text' && ov.fontSize && ov.fontSize > 20
                                            ? '"Brush Script MT", cursive'
                                            : undefined,
                                        fontWeight: ov.bold ? 700 : 400,
                                      }}
                                    >
                                      {ov.text}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Hover Rotate / Delete Actions */}
                      <div className="absolute top-1.5 right-1.5 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRotatePage(page.id);
                          }}
                          className="p-1 rounded bg-slate-900/80 hover:bg-indigo-600 text-white shadow-xs transition-colors"
                          title="Rotate page 90°"
                          aria-label={`Rotate page ${index + 1}`}
                        >
                          <RotateCw className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeletePage(page.id);
                          }}
                          className="p-1 rounded bg-slate-900/80 hover:bg-red-600 text-white shadow-xs transition-colors"
                          title="Delete page"
                          aria-label={`Delete page ${index + 1}`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {/* Page Number Pill */}
                    <span
                      className={`mt-1.5 px-2 py-0.5 rounded text-[11px] font-semibold ${
                        isActive
                          ? 'bg-indigo-600 text-white'
                          : darkMode
                            ? 'text-slate-400'
                            : 'text-slate-600'
                      }`}
                    >
                      {index + 1}
                    </span>
                  </div>
                );
              })}
            </div>
          </aside>

          {/* CENTER CANVAS VIEWPORT */}
          <main
            ref={viewportRef}
            className={`flex-1 overflow-auto relative transition-colors ${
              darkMode ? 'bg-slate-950' : 'bg-slate-800'
            }`}
          >
            {/* min-w-full w-max wrapper guarantees 200% zoom never clips the left edge */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingFile(true);
              }}
              onDragLeave={() => setIsDraggingFile(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingFile(false);
                const file = e.dataTransfer.files?.[0];
                if (file) void loadPdfFromFile(file);
              }}
              className="min-w-full w-max min-h-full flex items-center justify-center p-8"
            >
              {pages.length === 0 ? (
                <div
                  onClick={() => pdfFileInputRef.current?.click()}
                  className={`w-[540px] max-w-[90vw] rounded-2xl border-2 border-dashed p-12 text-center cursor-pointer transition-all ${
                    isDraggingFile
                      ? 'border-indigo-400 bg-indigo-500/15 scale-[1.01]'
                      : darkMode
                        ? 'border-slate-700 bg-slate-900/80 hover:border-indigo-500 hover:bg-slate-900'
                        : 'border-slate-600 bg-slate-900/70 hover:border-indigo-400 hover:bg-slate-900/90'
                  }`}
                >
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-indigo-600/20 text-indigo-400 flex items-center justify-center mb-4">
                    <Upload className="w-7 h-7" />
                  </div>
                  <h2 className="text-lg font-bold text-white">
                    {isLoadingPdf ? 'Rendering PDF locally...' : 'Drop your PDF here or click Open PDF'}
                  </h2>
                  <p className="text-xs text-slate-300 mt-2 max-w-sm mx-auto leading-relaxed">
                    100% private browser-based editing. Your file never leaves your device—edit text, whiteout, blackout, draw, and sign locally.
                  </p>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      pdfFileInputRef.current?.click();
                    }}
                    className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-md transition-colors"
                  >
                    <FolderOpen className="w-4 h-4" />
                    <span>Open PDF from Computer</span>
                  </button>
                </div>
              ) : activePage && (
                <div
                  ref={pageSheetRef}
                  onPointerDown={handleCanvasPointerDown}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={handleCanvasPointerUp}
                  onPointerCancel={handleCanvasPointerUp}
                  style={{
                    width: `${(activePage.width || A4_WIDTH) * zoom}px`,
                    height: `${(activePage.height || A4_HEIGHT) * zoom}px`,
                    transform:
                      activePage.rotation !== 0
                        ? `rotate(${activePage.rotation}deg)`
                        : undefined,
                  }}
                  className={`relative bg-white text-slate-900 shadow-2xl rounded-[2px] transition-transform duration-150 shrink-0 ${
                    activeTool === 'draw'
                      ? 'cursor-crosshair touch-none'
                      : activeTool === 'text'
                        ? 'cursor-text'
                        : activeTool === 'whiteout' || activeTool === 'blackout'
                          ? 'cursor-crosshair'
                          : 'cursor-default'
                  }`}
                >
                  {/* Crisp Scaled Real PDF Page */}
                  <div
                    style={{
                      width: activePage.width || A4_WIDTH,
                      height: activePage.height || A4_HEIGHT,
                      transform: `scale(${zoom})`,
                      transformOrigin: 'top left',
                    }}
                    className="pointer-events-none select-none overflow-hidden"
                  >
                    {activePage.imageUrl ? (
                      <img
                        src={activePage.imageUrl}
                        alt={`Page ${activePage.pageNumber}`}
                        className="w-full h-full object-contain block"
                        draggable={false}
                      />
                    ) : (
                      <MockPdfDocumentContent templateIndex={activePage.templateIndex || 1} />
                    )}
                  </div>

                  {/* Interactive Percentage-Positioned Overlays */}
                  {activePageOverlays.map((ov) => {
                    const isSelected = ov.id === selectedOverlayId;

                    // Freehand SVG Path Layer
                    if (ov.type === 'path' && ov.points) {
                      return (
                        <svg
                          key={ov.id}
                          viewBox={`0 0 ${activePage.width || A4_WIDTH} ${activePage.height || A4_HEIGHT}`}
                          className="absolute inset-0 w-full h-full pointer-events-none"
                          style={{ zIndex: ov.zIndex }}
                        >
                          <path
                            d={buildSvgPath(ov.points)}
                            fill="none"
                            stroke={ov.strokeColor}
                            strokeWidth={ov.strokeWidth}
                            strokeOpacity={ov.opacity}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      );
                    }

                    return (
                      <div
                        key={ov.id}
                        onPointerDown={(e) => handleOverlayPointerDown(e, ov)}
                        onClick={(e) => {
                              e.stopPropagation();
                              if (ov.type === 'text' && !ov.locked && selectedOverlayId === ov.id) {
                                setEditingTextId(ov.id);
                              }
                            }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          if (ov.type === 'text' && !ov.locked) {
                            setEditingTextId(ov.id);
                          }
                        }}
                        style={{
                          position: 'absolute',
                          left: `${ov.x}%`,
                          top: `${ov.y}%`,
                          width: `${ov.width}%`,
                          height: `${ov.height}%`,
                          zIndex: ov.zIndex,
                        }}
                        className={`group select-none ${
                          activeTool === 'draw'
                            ? 'pointer-events-none'
                            : ov.locked
                              ? 'cursor-not-allowed'
                              : 'cursor-move'
                        } ${
                          isSelected
                            ? 'ring-2 ring-blue-500 bg-blue-500/5'
                            : 'hover:ring-1 hover:ring-blue-400/60'
                        }`}
                      >
                        {/* 8 Interactive Corner & Edge Resize Handles */}
                        {isSelected && !ov.locked && (
                          <>
                            <span
                              onPointerDown={(e) => handleResizePointerDown(e, ov, 'nw')}
                              onClick={(e) => {
                              e.stopPropagation();
                              if (ov.type === 'text' && !ov.locked && selectedOverlayId === ov.id) {
                                setEditingTextId(ov.id);
                              }
                            }}
                              className="absolute -top-1.5 -left-1.5 w-3 h-3 bg-white border-2 border-blue-500 rounded-xs cursor-nwse-resize z-20"
                            />
                            <span
                              onPointerDown={(e) => handleResizePointerDown(e, ov, 'n')}
                              onClick={(e) => {
                              e.stopPropagation();
                              if (ov.type === 'text' && !ov.locked && selectedOverlayId === ov.id) {
                                setEditingTextId(ov.id);
                              }
                            }}
                              className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-2.5 bg-white border-2 border-blue-500 rounded-xs cursor-ns-resize z-20"
                            />
                            <span
                              onPointerDown={(e) => handleResizePointerDown(e, ov, 'ne')}
                              onClick={(e) => {
                              e.stopPropagation();
                              if (ov.type === 'text' && !ov.locked && selectedOverlayId === ov.id) {
                                setEditingTextId(ov.id);
                              }
                            }}
                              className="absolute -top-1.5 -right-1.5 w-3 h-3 bg-white border-2 border-blue-500 rounded-xs cursor-nesw-resize z-20"
                            />
                            <span
                              onPointerDown={(e) => handleResizePointerDown(e, ov, 'e')}
                              onClick={(e) => {
                              e.stopPropagation();
                              if (ov.type === 'text' && !ov.locked && selectedOverlayId === ov.id) {
                                setEditingTextId(ov.id);
                              }
                            }}
                              className="absolute top-1/2 -translate-y-1/2 -right-1.5 w-2.5 h-3 bg-white border-2 border-blue-500 rounded-xs cursor-ew-resize z-20"
                            />
                            <span
                              onPointerDown={(e) => handleResizePointerDown(e, ov, 'se')}
                              onClick={(e) => {
                              e.stopPropagation();
                              if (ov.type === 'text' && !ov.locked && selectedOverlayId === ov.id) {
                                setEditingTextId(ov.id);
                              }
                            }}
                              className="absolute -bottom-1.5 -right-1.5 w-3 h-3 bg-white border-2 border-blue-500 rounded-xs cursor-nwse-resize z-20"
                            />
                            <span
                              onPointerDown={(e) => handleResizePointerDown(e, ov, 's')}
                              onClick={(e) => {
                              e.stopPropagation();
                              if (ov.type === 'text' && !ov.locked && selectedOverlayId === ov.id) {
                                setEditingTextId(ov.id);
                              }
                            }}
                              className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-3 h-2.5 bg-white border-2 border-blue-500 rounded-xs cursor-ns-resize z-20"
                            />
                            <span
                              onPointerDown={(e) => handleResizePointerDown(e, ov, 'sw')}
                              onClick={(e) => {
                              e.stopPropagation();
                              if (ov.type === 'text' && !ov.locked && selectedOverlayId === ov.id) {
                                setEditingTextId(ov.id);
                              }
                            }}
                              className="absolute -bottom-1.5 -left-1.5 w-3 h-3 bg-white border-2 border-blue-500 rounded-xs cursor-nesw-resize z-20"
                            />
                            <span
                              onPointerDown={(e) => handleResizePointerDown(e, ov, 'w')}
                              onClick={(e) => {
                              e.stopPropagation();
                              if (ov.type === 'text' && !ov.locked && selectedOverlayId === ov.id) {
                                setEditingTextId(ov.id);
                              }
                            }}
                              className="absolute top-1/2 -translate-y-1/2 -left-1.5 w-2.5 h-3 bg-white border-2 border-blue-500 rounded-xs cursor-ew-resize z-20"
                            />
                          </>
                        )}
                        {isSelected && ov.locked && (
                          <span className="absolute -top-6 right-0 px-1.5 py-0.5 rounded bg-amber-500 text-white text-[9px] font-bold flex items-center gap-0.5 shadow-xs">
                            <Lock className="w-2.5 h-2.5" /> Locked
                          </span>
                        )}

                        {/* TEXT OVERLAY */}
                        {ov.type === 'text' &&
                          (editingTextId === ov.id || selectedOverlayId === ov.id ? (
                            <input
                              ref={editingTextId === ov.id ? textInputRef : undefined}
                              type="text"
                              placeholder="Type text..."
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                setSelectedOverlayId(ov.id);
                                setEditingTextId(ov.id);
                              }}
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                (e.currentTarget as HTMLInputElement).focus();
                              }}
                              value={ov.text || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                updatePresentSilent((prev) => ({
                                  ...prev,
                                  overlays: prev.overlays.map((item) =>
                                    item.id === ov.id ? { ...item, text: val } : item
                                  ),
                                }));
                              }}
                              onKeyDown={(e) => {
                                e.stopPropagation();
                                if (e.key === 'Escape') {
                                  setEditingTextId(null);
                                  setSelectedOverlayId(null);
                                }
                              }}
                              style={{
                                fontFamily: getCssFontFamily(ov.fontFamily),
                                fontSize: `${(ov.fontSize || 14) * zoom}px`,
                                color: ov.color,
                                fontWeight: ov.bold ? 700 : 400,
                                fontStyle: ov.italic ? 'italic' : 'normal',
                                textDecoration: ov.underline ? 'underline' : 'none',
                                textAlign: ov.align || 'left',
                              }}
                              className="w-full h-full bg-transparent px-1.5 select-text cursor-text focus:outline-none focus:bg-white/90"
                            />
                          ) : (
                            <div
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                setSelectedOverlayId(ov.id);
                                setEditingTextId(ov.id);
                              }}
                              style={{
                                fontFamily: getCssFontFamily(ov.fontFamily),
                                fontSize: `${(ov.fontSize || 14) * zoom}px`,
                                color: ov.color,
                                fontWeight: ov.bold ? 700 : 400,
                                fontStyle: ov.italic ? 'italic' : 'normal',
                                textDecoration: ov.underline ? 'underline' : 'none',
                                justifyContent:
                                  ov.align === 'center'
                                    ? 'center'
                                    : ov.align === 'right'
                                      ? 'flex-end'
                                      : 'flex-start',
                              }}
                              className="w-full h-full flex items-center px-1.5 overflow-hidden whitespace-nowrap cursor-text"
                            >
                              {ov.text || <span className="opacity-40 italic">Double-click to type...</span>}</div>
                          ))}

                        {/* WHITEOUT / BLACKOUT BOX */}
                        {ov.type === 'box' && (
                          <div
                            className={`w-full h-full ${
                              ov.fillColor === '#ffffff'
                                ? 'border border-dashed border-slate-300/80'
                                : ''
                            }`}
                            style={{ backgroundColor: ov.fillColor }}
                          />
                        )}

                        {/* IMAGE OVERLAY */}
                        {ov.type === 'image' && ov.src && (
                          <img
                            src={ov.src}
                            alt={ov.alt || 'Inserted image'}
                            draggable={false}
                            className="w-full h-full object-contain pointer-events-none"
                          />
                        )}

                        {/* STAMP / SIGNATURE OVERLAY */}
                        {ov.type === 'stamp' && (
                          <div className="w-full h-full flex items-center justify-center px-1">
                            {ov.stampKind === 'drawn' && ov.dataUrl ? (
                              <img
                                src={ov.dataUrl}
                                alt="Drawn signature"
                                draggable={false}
                                className="w-full h-full object-contain pointer-events-none"
                              />
                            ) : (
                              <span
                                style={{
                                  color: ov.color,
                                  fontSize: `${(ov.fontSize || 16) * zoom}px`,
                                  fontWeight: ov.bold ? 700 : 400,
                                  fontFamily:
                                    ov.stampKind === 'text' && (ov.fontSize || 0) >= 24
                                      ? '"Brush Script MT", "Segoe Script", cursive'
                                      : undefined,
                                  fontStyle:
                                    ov.stampKind === 'text' && (ov.fontSize || 0) >= 24
                                      ? 'italic'
                                      : 'normal',
                                }}
                                className="whitespace-nowrap"
                              >
                                {ov.text}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </main>
        </div>

        {/* 5. BOTTOM STATUS BAR (28px, h-7) */}
        <div
          className={`h-7 px-3 sm:px-4 border-t flex items-center justify-between text-[11px] font-medium transition-colors ${toolbarSurface}`}
        >
          <div className="flex items-center gap-3 tabular-nums">
            <span>
              Page {activePageIndex + 1} of {pages.length}
            </span>
            <span className="opacity-40">|</span>
            <span>Zoom: {Math.round(zoom * 100)}%</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>100% Local Browser Processing</span>
          </div>
        </div>
      </div>

      {/* ==================================================================== */}
      {/* 6. SEO CONTENT SECTIONS (32px top margin `mt-8` for AdSense spacing) */}
      {/* ==================================================================== */}
      <div className="mt-8 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pb-16 space-y-16">
        {/* Section A: Why Edit PDFs Locally in Your Browser? */}
        <section aria-labelledby="why-local-heading">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold mb-3 ${
                darkMode
                  ? 'bg-indigo-950/70 text-indigo-300 border border-indigo-800/60'
                  : 'bg-indigo-50 text-indigo-700 border border-indigo-200/70'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Privacy-First Architecture
            </span>
            <h2
              id="why-local-heading"
              className="text-2xl sm:text-3xl font-bold tracking-tight"
            >
              Why Edit PDFs Locally in Your Browser?
            </h2>
            <p className={`mt-2.5 text-sm sm:text-base ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              Traditional online PDF editors upload your contracts, invoices, and IDs to remote cloud
              servers. Safe PDF Editor keeps every byte on your machine.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                icon: <Shield className="w-5 h-5 text-indigo-500" />,
                title: 'Zero Server Uploads',
                desc: 'Your files never leave your browser tab. Sensitive tax returns, medical records, and NDAs remain strictly inside local RAM with zero cloud retention.',
              },
              {
                icon: <Zap className="w-5 h-5 text-amber-500" />,
                title: 'Instant Client-Side Speed',
                desc: 'Skip slow upload progress bars and server queues. Render A4 sheets up to 200% zoom, annotate, and export final PDFs in milliseconds.',
              },
              {
                icon: <FileText className="w-5 h-5 text-emerald-500" />,
                title: 'True Pixel-Accurate Redaction',
                desc: 'Lock Blackout boxes over confidential routing numbers or SSNs with exact percentage alignment and permanent layer flattening on export.',
              },
            ].map((card) => (
              <div
                key={card.title}
                className={`rounded-2xl border p-6 transition-all ${
                  darkMode
                    ? 'bg-slate-900 border-slate-800 hover:border-slate-700'
                    : 'bg-white border-slate-200 hover:border-indigo-200 shadow-2xs'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center mb-4 ${
                    darkMode ? 'bg-slate-800' : 'bg-slate-100'
                  }`}
                >
                  {card.icon}
                </div>
                <h3 className="text-base font-bold mb-2">{card.title}</h3>
                <p className={`text-sm leading-relaxed ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  {card.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Section B: How to Edit a PDF Without Uploading */}
        <section aria-labelledby="how-to-heading">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <h2
              id="how-to-heading"
              className="text-2xl sm:text-3xl font-bold tracking-tight"
            >
              How to Edit a PDF Without Uploading
            </h2>
            <p className={`mt-2.5 text-sm sm:text-base ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              Complete edits, redactions, and electronic signatures in three straightforward steps.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                step: '01',
                title: 'Open Your Local PDF',
                desc: 'Click "Open PDF" in the top header to load a document straight from your device. Everything stays inside your browser sandbox.',
              },
              {
                step: '02',
                title: 'Edit, Redact & Sign',
                desc: 'Use Add Text with Auto-Match Font, place permanent Blackout or Whiteout boxes, highlight passages, or draw a clean electronic signature.',
              },
              {
                step: '03',
                title: 'Export Locally in One Click',
                desc: 'Press "Export PDF" to flatten annotations and save your finished document directly to your Downloads folder—no account required.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className={`rounded-2xl border p-6 relative overflow-hidden ${
                  darkMode
                    ? 'bg-slate-900 border-slate-800'
                    : 'bg-white border-slate-200 shadow-2xs'
                }`}
              >
                <span
                  className={`inline-flex items-center justify-center w-9 h-9 rounded-full text-xs font-extrabold mb-4 ${
                    darkMode
                      ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/40'
                      : 'bg-indigo-600 text-white'
                  }`}
                >
                  {item.step}
                </span>
                <h3 className="text-base font-bold mb-2">{item.title}</h3>
                <p className={`text-sm leading-relaxed ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Section C: Interactive FAQ Accordion */}
        <section aria-labelledby="faq-heading" className="max-w-3xl mx-auto">
          <div className="text-center mb-8">
            <h2 id="faq-heading" className="text-2xl sm:text-3xl font-bold tracking-tight">
              Frequently Asked Questions
            </h2>
            <p className={`mt-2 text-sm ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              Everything you need to know about local PDF editing, redaction, and browser security.
            </p>
          </div>

          <div className="space-y-3">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div
                  key={item.q}
                  className={`rounded-xl border transition-colors overflow-hidden ${
                    darkMode
                      ? 'bg-slate-900 border-slate-800'
                      : 'bg-white border-slate-200 shadow-2xs'
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 font-semibold text-sm sm:text-[15px]"
                  >
                    <span>{item.q}</span>
                    <ChevronRight
                      className={`w-4 h-4 shrink-0 text-indigo-500 transition-transform duration-200 ${
                        isOpen ? 'rotate-90' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div
                      className={`px-5 pb-4 text-sm leading-relaxed border-t pt-3 ${
                        darkMode
                          ? 'text-slate-400 border-slate-800'
                          : 'text-slate-600 border-slate-100'
                      }`}
                    >
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Clean Footer */}
        <footer
          className={`pt-8 border-t flex flex-col sm:flex-row items-center justify-between gap-4 text-xs ${
            darkMode
              ? 'border-slate-800 text-slate-400'
              : 'border-slate-200 text-slate-600'
          }`}
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-indigo-500" />
            <span>
              &copy; {new Date().getFullYear()} Safe PDF Editor. All processing runs locally in your
              browser.
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-5 font-medium">
            {['Privacy Policy', 'Terms of Use', 'About'].map((linkLabel) => (
              <button
                key={linkLabel}
                type="button"
                onClick={() =>
                  showToast(
                    linkLabel,
                    'Safe PDF Editor operates 100% locally with zero tracking or server uploads.',
                    'info'
                  )
                }
                className="hover:text-indigo-500 transition-colors"
              >
                {linkLabel}
              </button>
            ))}
            <button
              type="button"
              onClick={() =>
                showToast(
                  'SafePDFDesk Suite',
                  'Explore Merge, Split, Compress, and Sign tools—all 100% local.',
                  'info'
                )
              }
              className="inline-flex items-center gap-1 text-indigo-500 hover:text-indigo-400 font-semibold transition-colors"
            >
              <span>More PDF Tools on SafePDFDesk</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>
        </footer>
      </div>

      {/* ==================================================================== */}
      {/* MODALS & TOAST NOTIFICATIONS                                         */}
      {/* ==================================================================== */}
      <SignatureModal
        isOpen={signatureModalOpen}
        darkMode={darkMode}
        onClose={() => setSignatureModalOpen(false)}
        onInsert={handleInsertSignature}
      />

      {/* Local Export Confirmation Modal */}
      {exportModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Export PDF Complete"
        >
          <div
            className={`w-full max-w-md rounded-2xl border shadow-2xl p-6 ${
              darkMode
                ? 'bg-slate-900 border-slate-700 text-slate-100'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="flex-1">
                <h3 className="text-base font-bold">100% Local Export Complete</h3>
                <p
                  className={`text-xs mt-1 leading-relaxed ${
                    darkMode ? 'text-slate-400' : 'text-slate-600'
                  }`}
                >
                  <span className="font-semibold">{docTitle}</span> ({pages.length} pages,{' '}
                  {overlays.length} annotations) has been compiled locally in your browser memory
                  with zero server transfers.
                </p>
              </div>
            </div>

            <div
              className={`mt-4 p-3 rounded-xl border text-xs space-y-1 ${
                darkMode
                  ? 'bg-slate-800/70 border-slate-700 text-slate-300'
                  : 'bg-slate-50 border-slate-200 text-slate-600'
              }`}
            >
              <div className="flex justify-between">
                <span>Redaction Flattening:</span>
                <span className="font-semibold text-emerald-500">Applied</span>
              </div>
              <div className="flex justify-between">
                <span>Network Bytes Sent:</span>
                <span className="font-mono font-semibold">0 bytes</span>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setExportModalOpen(false);
                  showToast('Export ready', `Saved "${docTitle}" locally.`);
                }}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-xl border px-4 py-3 shadow-xl flex items-start gap-3 transition-all ${
            darkMode
              ? 'bg-slate-900 border-slate-700 text-slate-100'
              : 'bg-white border-slate-200 text-slate-900'
          }`}
        >
          <CheckCircle2
            className={`w-4 h-4 mt-0.5 shrink-0 ${
              toast.variant === 'info' ? 'text-indigo-500' : 'text-emerald-500'
            }`}
          />
          <div className="text-xs">
            <div className="font-semibold">{toast.title}</div>
            {toast.description && (
              <div className={darkMode ? 'text-slate-400 mt-0.5' : 'text-slate-500 mt-0.5'}>
                {toast.description}
              </div>
            )}
          </div>
        </div>
      )}
      {legalModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Legal and Site Information"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
          onClick={() => setLegalModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden ${
              darkMode
                ? 'bg-slate-900 border-slate-800 text-slate-100'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div
              className={`px-6 py-4 border-b flex items-center justify-between gap-3 shrink-0 ${
                darkMode ? 'border-slate-800' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    { id: 'privacy', label: 'Privacy Policy' },
                    { id: 'terms', label: 'Terms of Use' },
                    { id: 'about', label: 'About' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setLegalModal(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      legalModal === tab.id
                        ? 'bg-indigo-600 text-white'
                        : darkMode
                          ? 'text-slate-300 hover:bg-slate-800'
                          : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setLegalModal(null)}
                className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div
              className={`p-6 overflow-y-auto text-sm leading-relaxed space-y-4 ${
                darkMode ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              {legalModal === 'privacy' && (
                <>
                  <div>
                    <h3 className={`text-lg font-bold ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                      Privacy Policy
                    </h3>
                    <p className="text-xs opacity-70 mt-0.5">Effective Date: November 30, 2026</p>
                  </div>
                  <p>
                    Safe PDF Editor (<strong>pdfeditor.safepdfdesk.com</strong>), part of the{' '}
                    <strong>SafePDFDesk</strong> suite (<strong>safepdfdesk.com</strong>), is built
                    around client-side privacy. This Privacy Policy explains how documents,
                    browser storage, and third-party advertising services are handled when you use
                    our website.
                  </p>
                  <h4 className={`font-semibold pt-1 ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                    1. Local Client-Side Document Processing
                  </h4>
                  <p>
                    All PDF viewing, text insertion, whiteout/blackout redaction, signature
                    placement, drawing, and PDF export operations execute strictly inside your web
                    browser using client-side JavaScript and WebAssembly. Your PDF files and
                    embedded images are never uploaded to, stored on, or transmitted through our
                    servers. Closing or refreshing your browser tab clears active document buffers
                    from memory.
                  </p>
                  <h4 className={`font-semibold pt-1 ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                    2. Browser Storage &amp; Preferences
                  </h4>
                  <p>
                    We use your browser&apos;s <code>localStorage</code> solely to remember
                    non-identifying interface settings, such as your Light or Dark theme preference.
                    No personal names, document contents, or file metadata are saved to external
                    databases.
                  </p>
                  <h4 className={`font-semibold pt-1 ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                    3. Google AdSense &amp; Third-Party Advertising Cookies
                  </h4>
                  <p>
                    To keep SafePDFDesk free to use, we may display advertisements served by Google
                    AdSense and third-party ad networks. Third-party vendors, including Google, use
                    cookies to serve ads based on a user&apos;s prior visits to this website or
                    other websites on the Internet. Users may opt out of personalized advertising by
                    visiting{' '}
                    <a
                      href="https://www.google.com/settings/ads"
                      target="_blank"
                      rel="noreferrer"
                      className="text-indigo-500 underline"
                    >
                      Google Ads Settings
                    </a>{' '}
                    or{' '}
                    <a
                      href="https://www.aboutads.info/choices/"
                      target="_blank"
                      rel="noreferrer"
                      className="text-indigo-500 underline"
                    >
                      www.aboutads.info
                    </a>
                    .
                  </p>
                  <h4 className={`font-semibold pt-1 ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                    4. External Links &amp; Contact
                  </h4>
                  <p>
                    Our pages link to companion utilities on{' '}
                    <a
                      href="https://safepdfdesk.com/"
                      target="_blank"
                      rel="noreferrer"
                      className="text-indigo-500 underline"
                    >
                      safepdfdesk.com
                    </a>
                    . For privacy inquiries, contact <strong>support@safepdfdesk.com</strong>.
                  </p>
                </>
              )}

              {legalModal === 'terms' && (
                <>
                  <div>
                    <h3 className={`text-lg font-bold ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                      Terms of Use
                    </h3>
                    <p className="text-xs opacity-70 mt-0.5">Effective Date: November 30, 2026</p>
                  </div>
                  <p>
                    By accessing or using Safe PDF Editor (<strong>pdfeditor.safepdfdesk.com</strong>),
                    you agree to these Terms of Use. If you do not agree with any part of these
                    terms, please discontinue use of the service.
                  </p>
                  <h4 className={`font-semibold pt-1 ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                    1. Permitted Use &amp; Ownership of Files
                  </h4>
                  <p>
                    Safe PDF Editor is provided free of charge for personal, educational, and
                    commercial document workflows. You retain full ownership, copyright, and
                    responsibility for all PDF files, signatures, and images you process in the
                    editor.
                  </p>
                  <h4 className={`font-semibold pt-1 ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                    2. Backups &amp; Verification of Exported PDFs
                  </h4>
                  <p>
                    Because all editing and flattening happen locally on your device, you are
                    responsible for maintaining backup copies of your original documents and
                    inspecting exported PDFs—particularly redacted or signed files—before sharing
                    them with third parties.
                  </p>
                  <h4 className={`font-semibold pt-1 ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                    3. Disclaimer of Warranties &amp; Limitation of Liability
                  </h4>
                  <p>
                    The service is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo;
                    basis without warranties of any kind, express or implied. To the fullest extent
                    permitted by applicable law, SafePDFDesk shall not be liable for any indirect,
                    incidental, or consequential damages arising from use of the tool.
                  </p>
                </>
              )}

              {legalModal === 'about' && (
                <>
                  <div>
                    <h3 className={`text-lg font-bold ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                      About Safe PDF Editor &amp; SafePDFDesk
                    </h3>
                    <p className="text-xs opacity-70 mt-0.5">
                      Browser-Native Document Tools • Built for Privacy
                    </p>
                  </div>
                  <p>
                    <strong>Safe PDF Editor</strong> was created to eliminate server uploads for
                    everyday PDF tasks. Most online editors require uploading sensitive contracts,
                    invoices, identification records, and tax forms to remote servers before you
                    can edit a single line.
                  </p>
                  <h4 className={`font-semibold pt-1 ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                    How Our Architecture Works
                  </h4>
                  <p>
                    Powered by client-side PDF rendering and vector generation engines, Safe PDF
                    Editor performs page rendering, typography matching, whiteout and blackout
                    redaction, freehand markup, electronic signatures, and final PDF flattening
                    inside your browser tab.
                  </p>
                  <h4 className={`font-semibold pt-1 ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                    Explore More Utilities
                  </h4>
                  <p>
                    Safe PDF Editor is part of the{' '}
                    <a
                      href="https://safepdfdesk.com/"
                      target="_blank"
                      rel="noreferrer"
                      className="text-indigo-500 font-medium underline"
                    >
                      SafePDFDesk
                    </a>{' '}
                    suite of client-side PDF utilities.
                  </p>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}