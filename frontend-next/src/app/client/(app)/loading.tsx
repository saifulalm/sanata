"use client";

import { Loader2 } from "lucide-react";

export default function Loading() {
  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="text-center">
        <div className="mx-auto mb-4 flex h-16 w-24 items-center justify-center rounded-2xl border border-desert-400/30 bg-charcoal-800 animate-pulse">
          {/* Logo ikon resmi SANATA (Brand Guideline) — cincin saling terhubung, artwork solid */}
          <img src="/brand/sanata-logo-icon.png" alt="SANATA" className="h-8 w-auto" />
        </div>
        <div className="flex items-center justify-center gap-2 text-charcoal-300">
          <Loader2 className="w-5 h-5 animate-spin text-desert-400" />
          <span className="text-sm font-medium">Memuat...</span>
        </div>
        <div className="flex items-center justify-center gap-1.5 mt-4">
          <span className="w-2 h-2 rounded-full bg-desert-400 animate-bounce" style={{ animationDelay: "0ms" }} />
          <span className="w-2 h-2 rounded-full bg-desert-500 animate-bounce" style={{ animationDelay: "150ms" }} />
          <span className="w-2 h-2 rounded-full bg-desert-600 animate-bounce" style={{ animationDelay: "300ms" }} />
        </div>
      </div>
    </div>
  );
}
