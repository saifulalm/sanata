"use client";

/**
 * DocumentPreviewModal — Preview dokumen di modal
 * Supports: PDF (iframe viewer), Image (img tag), Lainnya (download only)
 */

import React, { useState, useEffect, useRef } from "react";
import clsx from "clsx";
import {
  X,
  Download,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Maximize2,
  FileText,
  ExternalLink,
  Eye,
  Loader2,
  AlertCircle,
} from "lucide-react";

interface DocumentPreviewModalProps {
  /** Document info */
  name: string;
  url: string;
  type?: string; // "pdf", "image", "doc", "xls", "other"
  mimeType?: string;
  size?: string;
  letterDate?: string;
  letterNumber?: string;
  /** Jika ada beberapa dokumen (multiple pages/files) */
  documents?: Array<{ name: string; url: string; type?: string; mimeType?: string; size?: string }>;
  /** Page/index saat pertama dibuka */
  initialIndex?: number;
  /** Callback saat close */
  onClose: () => void;
}

function getDocumentType(url: string, mimeType?: string, typeHint?: string): string {
  if (typeHint) return typeHint;

  const ext = url.split(".").pop()?.toLowerCase() || "";
  const mime = mimeType?.toLowerCase() || "";

  if (mime.includes("pdf") || ext === "pdf") return "pdf";
  if (mime.includes("image") || ["jpg", "jpeg", "png", "gif", "webp", "svg"].includes(ext)) return "image";
  if (mime.includes("word") || ["doc", "docx"].includes(ext)) return "doc";
  if (mime.includes("excel") || ["xls", "xlsx"].includes(ext)) return "xls";
  if (mime.includes("presentation") || ["ppt", "pptx"].includes(ext)) return "ppt";
  if (mime.includes("text") || ext === "txt") return "text";
  return "other";
}

function DocumentPreviewContent({
  url,
  type,
  name,
  onZoomIn,
  onZoomOut,
  zoom,
}: {
  url: string;
  type: string;
  name: string;
  onZoomIn: () => void;
  onZoomOut: () => void;
  zoom: number;
}) {
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Reset status loading/error saat URL dokumen berganti. Penulisan state
  // dilakukan lewat microtask supaya tidak menyebabkan cascading render
  // di dalam body effect.
  useEffect(() => {
    queueMicrotask(() => {
      setIsLoading(true);
      setError(null);
    });
  }, [url]);

  if (type === "pdf") {
    return (
      <div className="flex-1 flex flex-col overflow-hidden">
        {isLoading && (
          <div className="absolute inset-0 flex items-center justify-center bg-charcoal-900 z-10">
            <Loader2 className="w-8 h-8 text-desert-400 animate-spin" />
          </div>
        )}
        {error ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center">
              <AlertCircle className="w-12 h-12 text-red-400 mx-auto mb-4" />
              <p className="text-charcoal-300 mb-2">Tidak dapat memuat PDF</p>
              <p className="text-charcoal-500 text-sm">{error}</p>
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-desert-400 text-charcoal-900 rounded-lg hover:bg-desert-300 transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
                Buka di tab baru
              </a>
            </div>
          </div>
        ) : (
          <iframe
            key={url}
            src={`${url}#toolbar=1&navpanes=1&scrollbar=1`}
            className="flex-1 w-full border-0"
            onLoad={() => setIsLoading(false)}
            onError={() => { setIsLoading(false); setError("Gagal memuat dokumen"); }}
            title={name}
          />
        )}
      </div>
    );
  }

  if (type === "image") {
    return (
      <div className="flex-1 flex items-center justify-center overflow-auto bg-charcoal-950/50 p-4 relative">
        {isLoading && (
          <div className="absolute inset-0 flex items-center justify-center z-10">
            <Loader2 className="w-8 h-8 text-desert-400 animate-spin" />
          </div>
        )}
        <img
          key={url}
          src={url}
          alt={name}
          className="max-w-full max-h-full object-contain transition-transform"
          style={{ transform: `scale(${zoom})` }}
          onLoad={() => setIsLoading(false)}
          onError={() => { setIsLoading(false); setError("Gagal memuat gambar"); }}
        />
        {error && (
          <div className="absolute inset-0 flex items-center justify-center">
            <p className="text-red-400">{error}</p>
          </div>
        )}
      </div>
    );
  }

  // Other types: download only
  return (
    <div className="flex-1 flex items-center justify-center">
      <div className="text-center">
        <div className="w-20 h-20 mx-auto mb-6 rounded-2xl bg-charcoal-800 flex items-center justify-center">
          <FileText className="w-10 h-10 text-charcoal-500" />
        </div>
        <p className="text-charcoal-300 font-semibold mb-2">{name}</p>
        <p className="text-charcoal-500 text-sm mb-6">
          Format ini tidak dapat di-preview. Silakan unduh untuk melihat.
        </p>
        <a
          href={url}
          download={name}
          className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-desert-400 to-amber-500 text-charcoal-900 font-semibold rounded-xl hover:shadow-lg hover:shadow-desert-400/25 transition-all"
        >
          <Download className="w-5 h-5" />
          Unduh Dokumen
        </a>
      </div>
    </div>
  );
}

export default function DocumentPreviewModal({
  name,
  url,
  type,
  mimeType,
  size,
  letterDate,
  letterNumber,
  documents,
  initialIndex = 0,
  onClose,
}: DocumentPreviewModalProps) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [zoom, setZoom] = useState(1);
  const [showInfo, setShowInfo] = useState(false);

  const docList = documents || [{ name, url, type, mimeType }];
  const currentDoc = docList[currentIndex];
  const docType = getDocumentType(currentDoc.url, currentDoc.mimeType, currentDoc.type);
  const totalDocs = docList.length;

  // Keyboard navigation
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && currentIndex > 0) setCurrentIndex((i) => i - 1);
      if (e.key === "ArrowRight" && currentIndex < totalDocs - 1) setCurrentIndex((i) => i + 1);
      if (e.key === "+" || e.key === "=") setZoom((z) => Math.min(z + 0.25, 3));
      if (e.key === "-") setZoom((z) => Math.max(z - 0.25, 0.5));
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [onClose, currentIndex, totalDocs]);

  // Prevent body scroll
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, []);

  return (
    <div className="fixed inset-0 z-50 bg-black/95 flex flex-col animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 bg-charcoal-900/50 backdrop-blur-sm border-b border-charcoal-800">
        {/* Left: doc info */}
        <div className="flex items-center gap-4 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-xl bg-desert-400/20 flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5 text-desert-400" />
          </div>
          <div className="min-w-0">
            <h2 className="font-semibold text-charcoal-100 truncate text-sm md:text-base">{currentDoc.name}</h2>
            <div className="flex items-center gap-3 text-xs text-charcoal-500">
              {letterNumber && <span>No. {letterNumber}</span>}
              {letterDate && <span>{letterDate}</span>}
              {currentDoc.size && <span>{currentDoc.size}</span>}
              {totalDocs > 1 && <span>{currentIndex + 1} / {totalDocs}</span>}
            </div>
          </div>
        </div>

        {/* Right: controls */}
        <div className="flex items-center gap-2 ml-4">
          {/* Zoom controls (images only) */}
          {docType === "image" && (
            <div className="flex items-center gap-1 mr-2">
              <button
                onClick={() => setZoom((z) => Math.max(z - 0.25, 0.5))}
                className="p-2 rounded-lg hover:bg-charcoal-700 transition-colors"
                title="Perkecil (-)"
              >
                <ZoomOut className="w-4 h-4 text-charcoal-400" />
              </button>
              <span className="text-xs text-charcoal-400 w-12 text-center">{Math.round(zoom * 100)}%</span>
              <button
                onClick={() => setZoom((z) => Math.min(z + 0.25, 3))}
                className="p-2 rounded-lg hover:bg-charcoal-700 transition-colors"
                title="Perbesar (+)"
              >
                <ZoomIn className="w-4 h-4 text-charcoal-400" />
              </button>
            </div>
          )}

          {/* Navigation */}
          {totalDocs > 1 && (
            <div className="flex items-center gap-1 mr-2">
              <button
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                disabled={currentIndex === 0}
                className="p-2 rounded-lg hover:bg-charcoal-700 transition-colors disabled:opacity-30"
              >
                <ChevronLeft className="w-4 h-4 text-charcoal-400" />
              </button>
              <button
                onClick={() => setCurrentIndex((i) => Math.min(totalDocs - 1, i + 1))}
                disabled={currentIndex === totalDocs - 1}
                className="p-2 rounded-lg hover:bg-charcoal-700 transition-colors disabled:opacity-30"
              >
                <ChevronRight className="w-4 h-4 text-charcoal-400" />
              </button>
            </div>
          )}

          {/* Download */}
          <a
            href={currentDoc.url}
            download={currentDoc.name}
            className="p-2 rounded-lg hover:bg-charcoal-700 transition-colors"
            title="Unduh"
          >
            <Download className="w-4 h-4 text-charcoal-400" />
          </a>

          {/* Open in new tab */}
          <a
            href={currentDoc.url}
            target="_blank"
            rel="noopener noreferrer"
            className="p-2 rounded-lg hover:bg-charcoal-700 transition-colors"
            title="Buka di tab baru"
          >
            <ExternalLink className="w-4 h-4 text-charcoal-400" />
          </a>

          {/* Info toggle */}
          <button
            onClick={() => setShowInfo(!showInfo)}
            className={clsx(
              "p-2 rounded-lg transition-colors",
              showInfo ? "bg-desert-400/20 text-desert-400" : "hover:bg-charcoal-700 text-charcoal-400"
            )}
            title="Info dokumen"
          >
            <Eye className="w-4 h-4" />
          </button>

          {/* Close */}
          <button
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-charcoal-700 transition-colors ml-1"
            title="Tutup (Esc)"
          >
            <X className="w-5 h-5 text-charcoal-400" />
          </button>
        </div>
      </div>

      {/* Info panel */}
      {showInfo && (
        <div className="px-6 py-3 bg-charcoal-900/50 border-b border-charcoal-800">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div>
              <p className="text-charcoal-500 text-xs">Nama File</p>
              <p className="text-charcoal-200 font-medium truncate">{currentDoc.name}</p>
            </div>
            <div>
              <p className="text-charcoal-500 text-xs">Tipe</p>
              <p className="text-charcoal-200 font-medium uppercase">{docType}</p>
            </div>
            <div>
              <p className="text-charcoal-500 text-xs">Ukuran</p>
              <p className="text-charcoal-200 font-medium">{currentDoc.size || "-"}</p>
            </div>
            <div>
              <p className="text-charcoal-500 text-xs">URL</p>
              <p className="text-charcoal-200 font-medium text-xs truncate" title={currentDoc.url}>
                {currentDoc.url.substring(0, 40)}...
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Content */}
      <DocumentPreviewContent
        url={currentDoc.url}
        type={docType}
        name={currentDoc.name}
        onZoomIn={() => setZoom((z) => Math.min(z + 0.25, 3))}
        onZoomOut={() => setZoom((z) => Math.max(z - 0.25, 0.5))}
        zoom={zoom}
      />

      {/* Footer: thumbnail strip for multi-doc */}
      {totalDocs > 1 && (
        <div className="px-6 py-3 bg-charcoal-900/50 border-t border-charcoal-800 flex items-center gap-2 overflow-x-auto">
          {docList.map((doc, idx) => (
            <button
              key={idx}
              onClick={() => setCurrentIndex(idx)}
              className={clsx(
                "shrink-0 w-12 h-12 rounded-lg overflow-hidden border-2 transition-all",
                idx === currentIndex
                  ? "border-desert-400"
                  : "border-transparent opacity-60 hover:opacity-100"
              )}
            >
              {getDocumentType(doc.url, doc.mimeType, doc.type) === "image" ? (
                <img src={doc.url} alt={doc.name} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full bg-charcoal-800 flex items-center justify-center">
                  <FileText className="w-5 h-5 text-charcoal-500" />
                </div>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
