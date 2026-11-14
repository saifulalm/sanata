/** Menguji regex split judul topik Instagram secara presisi. */
const cap = "Pekerjaan selesai hari ini. construction";

// Regex LITERAL persis seperti yang tertulis di source (mengandung `\\s`).
const asInSource = cap.split(/(?<=[.!?])\\s/)[0];
// Regex yang benar (mengandung `\s`).
const correct = cap.split(/(?<=[.!?])\s/)[0];

console.log("AS-SOURCE (\\\\s):", JSON.stringify(asInSource));
console.log("CORRECT   (\\s) :", JSON.stringify(correct));
console.log("SAMA? ->", asInSource === correct);
