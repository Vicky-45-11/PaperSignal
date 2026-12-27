export const INTENT_LABEL: Record<string, string> = {
  define: "Define", explain: "Explain", compare: "Compare", derive: "Derive", illustrate: "Illustrate",
  evaluate: "Evaluate", design: "Design", apply: "Apply", analyse: "Analyse",
};
export const COMPONENT_LABEL: Record<string, string> = {
  recurrence: "Historical recurrence", marks: "Marks contribution", recent: "Recent emphasis", syllabus: "Syllabus importance",
  consistency: "Historical gap signal", mastery_gap: "Your mastery gap",
};
export const STATE_LABEL: Record<string, string> = {
  queued: "Queued", validating: "Validating", extracting: "Extracting", ocr_processing: "OCR processing", parsing: "Parsing",
  embedding: "Embedding", clustering: "Clustering", analysing: "Analysing", awaiting_verification: "Awaiting verification",
  completed: "Completed", failed: "Failed", cancelled: "Cancelled",
};
export const STRENGTH_LABEL: Record<string, string> = { strong: "Strong evidence", moderate: "Moderate evidence", limited: "Limited evidence", insufficient: "Insufficient data" };
