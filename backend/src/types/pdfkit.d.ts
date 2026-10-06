// Type declarations for pdfkit (no @types package available)
declare module 'pdfkit' {
  import { Readable } from 'stream';
  interface PDFDocumentOptions {
    autoFirstPage?: boolean;
    bufferPages?: boolean;
    compress?: boolean;
    info?: Record<string, string>;
    margin?: number;
    margins?: { top?: number; bottom?: number; left?: number; right?: number };
    size?: string | [number, number];
    layout?: 'portrait' | 'landscape';
  }
  class PDFDocument {
    constructor(options?: PDFDocumentOptions);
    pipe(destination: Readable | { write: (chunk: Buffer) => void; end: () => void }): this;
    font(name: string): this;
    fontSize(size: number): this;
    text(text: string, x?: number, y?: number, options?: Record<string, unknown>): this;
    moveDown(lines?: number): this;
    moveTo(x1: number, y1: number): this;
    lineTo(x2: number, y2: number): this;
    stroke(): this;
    rect(x: number, y: number, width: number, height: number): this;
    end(): void;
    y: number;
  }
  export = PDFDocument;
}
