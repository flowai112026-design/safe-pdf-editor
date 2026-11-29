export const site = {
  name: "SafePDFDesk",
  domain: "SafePDFDesk.com",
  email: "support@safepdfdesk.com",
  promise: "100% Private. Files never leave your browser.",
};

export const tools = [
  { title: "Edit PDF", path: "/edit-pdf", description: "Add text, marks, and annotations to a PDF.", icon: "FilePenLine" },
  { title: "Compress PDF", path: "/compress-pdf", description: "Shrink PDF size while keeping pages clear.", icon: "FileDown" },
  { title: "Merge PDF", path: "/merge-pdf", description: "Combine multiple documents in your chosen order.", icon: "Files" },
  { title: "Split PDF", path: "/split-pdf", description: "Separate pages into smaller PDF files.", icon: "Scissors" },
  { title: "JPG to PDF", path: "/jpg-to-pdf", description: "Turn your images into a shareable PDF.", icon: "Image" },
  { title: "PDF to JPG", path: "/pdf-to-jpg", description: "Export PDF pages as image files.", icon: "Images" },
  { title: "Organize PDF", path: "/organize-pdf", description: "Reorder or remove pages from a document.", icon: "GalleryHorizontal" },
  { title: "Rotate PDF", path: "/rotate-pdf", description: "Correct page orientation in seconds.", icon: "RotateCw" },
  { title: "Add Page Numbers", path: "/add-page-numbers-pdf", description: "Number pages for easier navigation.", icon: "ListOrdered" },
  { title: "Watermark PDF", path: "/watermark-pdf", description: "Mark pages with a clear text watermark.", icon: "Stamp" },
  { title: "Sign PDF", path: "/sign-pdf", description: "Add your signature to a PDF document.", icon: "FileSignature" },
];

export const toolContent: Record<string, { title: string; seoTitle: string; meta: string; h1: string; subtitle: string }> = {
  "/edit-pdf": { title: "Edit PDF", seoTitle: "Free PDF Editor Online — Edit PDF Text, Whiteout & Annotate | SafePDFDesk", meta: "Use this free online PDF editor to edit PDF free in your browser. Add text, whiteout typos, draw, highlight, and annotate privately with no uploads.", h1: "Free Online PDF Editor", subtitle: "Edit PDF text and pages free in your browser. Add text, whiteout mistakes, place marks, highlight, and annotate without uploading your document." },
  "/compress-pdf": { title: "Compress PDF", seoTitle: "Compress PDF Online Free | SafePDFDesk", meta: "Compress PDF online free in your browser. Choose a quality level, compare file sizes, and keep your document private with no upload required.", h1: "Compress PDF", subtitle: "Make a PDF smaller without sending it anywhere." },
  "/merge-pdf": { title: "Merge PDF", seoTitle: "Merge PDF Online Free | SafePDFDesk", meta: "Merge PDF files online free and locally in your browser. Arrange documents, combine pages, and download one PDF without uploading files.", h1: "Merge PDF files", subtitle: "Bring documents together in the order you choose. Private, simple, and right in your browser." },
  "/split-pdf": { title: "Split PDF", seoTitle: "Split PDF Online Free | SafePDFDesk", meta: "Split PDF pages online free in your browser. Extract a page range or download individual pages as a ZIP without uploading your file.", h1: "Split PDF", subtitle: "Separate a PDF into the pages you need." },
  "/jpg-to-pdf": { title: "JPG to PDF", seoTitle: "JPG to PDF Converter Online Free | SafePDFDesk", meta: "Convert JPG or PNG images to PDF online free. Arrange images and choose a page size; conversion stays on your device.", h1: "JPG to PDF", subtitle: "Turn your images into a clean PDF, without uploads." },
  "/pdf-to-jpg": { title: "PDF to JPG", seoTitle: "PDF to JPG Converter Online Free | SafePDFDesk", meta: "Convert PDF pages to JPG online free in your browser. Download page images individually or together, with no document upload.", h1: "PDF to JPG", subtitle: "Get image files from your PDF right on your device." },
  "/organize-pdf": { title: "Organize PDF", seoTitle: "Organize PDF Pages Online Free | SafePDFDesk", meta: "Organize PDF pages online free. Reorder or remove pages in your browser and download a clean copy without uploading your document.", h1: "Organize PDF", subtitle: "Put pages in the right order and make your document flow." },
  "/rotate-pdf": { title: "Rotate PDF", seoTitle: "Rotate PDF Online Free | SafePDFDesk", meta: "Rotate PDF pages online free by 90, 180, or 270 degrees. Fix page orientation locally in your browser, with no upload.", h1: "Rotate PDF", subtitle: "Fix sideways pages without uploading your file." },
  "/add-page-numbers-pdf": { title: "Add Page Numbers to PDF", seoTitle: "Add Page Numbers to PDF Online Free | SafePDFDesk", meta: "Add page numbers to a PDF online free. Choose a position and numbering format, then download your locally processed document.", h1: "Add page numbers", subtitle: "Make long documents easier to navigate." },
  "/watermark-pdf": { title: "Watermark PDF", seoTitle: "Watermark PDF Online Free | SafePDFDesk", meta: "Add a custom text watermark to PDF pages online free. Set opacity and angle, with processing that stays in your browser.", h1: "Watermark PDF", subtitle: "Label your document with a watermark, privately." },
  "/sign-pdf": { title: "Sign PDF", seoTitle: "Sign PDF Online Free | SafePDFDesk", meta: "Sign a PDF online free by drawing or typing your signature. Choose its page and position; your document is processed locally.", h1: "Sign PDF", subtitle: "Add a signature to a PDF on your own device." },
};
