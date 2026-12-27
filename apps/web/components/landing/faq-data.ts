export const FAQ_ITEMS: [string, string][] = [
  ["Does PaperSignal predict my exam questions?", "No. It analyses what past papers asked and turns that into study priorities. Examiners can and do change direction, and any tool that promises otherwise is guessing. The Signal Score is a heuristic for ordering your study, not a probability."],
  ["How many papers do I need?", "Two papers show early patterns, with clear warnings about limited evidence. Five or more give stable topic statistics, and backtesting needs at least four earlier papers before a held-out one."],
  ["What if extraction gets a question wrong?", "Open the paper in the Verification Studio. Every extracted question sits beside its source page; you can edit, merge, split or exclude it, and your corrections survive re-analysis."],
  ["Do I need a syllabus?", "No, but it helps. With a syllabus, questions map to official units and topics and syllabus changes are detected. Without one, PaperSignal discovers topics from the questions themselves and labels them as discovered."],
  ["Does it use AI to write answers?", "Only from reference material you upload and are allowed to use, and every sourced sentence is cited. Without sources, the Answer Architect gives you a mark-appropriate structure to fill in. It never invents citations."],
  ["Who can see my papers?", "Only you. Files are private by default, administrators cannot open them, and you can export or delete everything at any time."],
  ["Which exam patterns does it understand?", "University semester papers with Part A/B/C and either-or choices, unit-wise papers, board-style sections, internal tests and objective papers. Sections, sub-parts, alternatives and marks are detected; anything uncertain is flagged for you to check."],
];
