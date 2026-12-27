/* Typed contracts for the PaperSignal API (mirrors FastAPI responses). */

export type ScoreComponent = { value: number | null; weight: number; effective_weight: number; contribution: number; explanation: string };
export type SignalScore = {
  score: number; rank?: number; components: Record<string, ScoreComponent>; evidence_strength: "strong" | "moderate" | "limited" | "insufficient";
  evidence_text: string; notes: string[]; is_probability: false;
};
export type TopicStats = {
  papers_analysed: number; papers_with: number; appearances: number; recurrence_rate: number; marks_total: number; marks_share: number;
  marks_per_appearance: number; recent_window: number; recent_rate: number; last_seen: string | null; papers_since_last: number;
  longest_gap: number; consistency: number; wording_diversity: number | null; sections: Record<string, number>; sessions: Record<string, number>;
  intents: Record<string, number>; timeline: { paper_id: string; label: string; marks: number }[];
};
export type Topic = {
  key: string; id: string; label: string; unit: string | null; unit_position: number | null; keywords: string[]; source: "syllabus" | "cluster";
  confidence: number; hours: number | null; stats: Partial<TopicStats>; score: SignalScore; mastery: number | null;
};
export type Relationship = { source: string; target: string; kind: "prerequisite" | "related" | "co_occurs"; verified: boolean; weight: number; evidence: Record<string, unknown> };
export type DriftChange = { kind: string; source: "official" | "inferred"; topic: string | null; label: string; detail: string; evidence: Record<string, unknown> };
export type Analysis = {
  analysis: { id: string; version: number; created_at: string; engine_version: string; embedding_provider: string; mode: string; warnings: string[];
    papers: number; questions: number; current_syllabus: string | null; unmapped: number; params: Record<string, unknown> };
  topics: Topic[];
  families: { key: string; label: string; topic: string; size: number; confidence: number }[];
  relationships: Relationship[];
  drift: { changes: DriftChange[]; note: string } | null;
  backtest: Backtest | Record<string, never>;
};
export type MetricSet = { precision: number; recall: number; marks_coverage: number; ndcg: number };
export type Backtest = {
  targets: number; min_train: number; ks: number[]; warnings: string[]; leakage_controls: string[];
  summary: Record<string, Record<string, Record<keyof MetricSet, { mean: number; std: number }>>>;
  rows?: { paper_id: string; label: string; train_papers: number; topics_ranked: number; metrics: Record<string, Record<string, MetricSet>> }[];
};
export type QuestionRow = {
  id: string; paper_id: string; paper_label: string; year: number | null; month_index: number; session: string | null; section: string | null;
  number: string; alternative: string | null; sub_label: string | null; text: string; marks: number | null; intent: string | null;
  page_number: number | null; group_key: string | null; topic: string | null; topic_label: string | null; unit: string | null;
  unit_position: number | null; family: string | null; topics: { key: string; label: string; weight: number; confidence: number; method: string; primary: boolean }[];
  confidence: number; flags: string[];
};
export type Job = {
  id: string; kind: string; state: string; progress: number; detail: string; attempts: number; max_attempts: number; error: string | null;
  dead_letter: boolean; history: { at: string; state: string; detail: string }[]; result: Record<string, unknown> | null; created_at: string;
  subject_id: string | null; paper_id: string | null;
};
export type Paper = {
  id: string; subject_id: string; filename: string; mime: string; size_bytes: number; status: string; page_count: number; ocr_pages: number;
  extraction_confidence: number | null; verified: boolean; label: string; institution: string | null; board: string | null; subject_name: string | null;
  subject_code: string | null; year: number | null; month: string | null; session: string | null; duration_minutes: number | null;
  total_marks: number | null; warnings: string[]; created_at: string; job?: Job; metadata_confidence: Record<string, unknown>;
};
export type ExtractedQuestion = {
  id: string; position: number; section: string | null; number: string; alternative: string | null; sub_label: string | null; text: string;
  marks: number | null; marks_source: string; page_number: number | null; bbox: number[] | null; confidence: number; flags: string[];
  intent: string | null; command_verbs: string[]; answer_depth: string | null; confirmed: boolean; excluded: boolean; user_edited: boolean;
  parent_id: string | null; group_id: string | null; container: boolean;
};
export type PaperDetail = Paper & {
  pages: { page_number: number; width: number; height: number; method: string; ocr_confidence: number | null; lines: { text: string; bbox: number[] | null }[] }[];
  questions: ExtractedQuestion[]; file_url: string;
};
export type Subject = {
  id: string; name: string; code: string | null; institution: string | null; exam_schema: string; exam_schema_label?: string; exam_date: string | null;
  is_demo: boolean; color: string; score_weights: Record<string, number> | null; papers: number;
  analysis: { id: string; version: number; created_at: string; questions: number; papers: number } | null;
};
export type User = {
  id: string; email: string; role: "student" | "educator" | "admin"; email_verified: boolean;
  profile: { display_name: string | null; institution_name: string | null; programme: string | null; semester: number | null; exam_system: string | null;
    language: string; daily_hours: number; onboarded: boolean; preferences: Record<string, unknown> };
};
export type StudyTask = {
  id: string; position: number; day_index: number; kind: "learn" | "revise" | "practice" | "break" | "buffer"; topic_key: string | null;
  topic_label: string | null; objective: string; minutes: number; question_ids: string[]; recall_prompt: string | null; practice_prompt: string | null;
  status: "pending" | "done" | "missed" | "skipped"; locked: boolean; completed_at: string | null;
};
export type Plan = {
  id: string; subject_id: string; name: string; strategy: string; days: number; daily_minutes: number; start_date: string; status: string;
  today_index: number; optimiser: OptimiserResult; settings: Record<string, unknown>; tasks: StudyTask[]; completion: number; missed: number;
};
export type OptimiserResult = {
  strategy: string; strategy_text: string; budget_hours: number; revision_buffer: number; solver: "greedy" | "knapsack";
  comparison: Record<"greedy" | "knapsack", { selected: string[]; hours: number; objective: number; historical_marks_coverage: number | null }>;
  order: string[]; topics: Record<string, { label: string; hours: number; value: number; selected: boolean; reasons: string[] }>;
  historical_marks_coverage: number | null; max_possible_coverage: number | null; disclaimer: string; strategies?: Record<string, string>;
};

export type Family = { key: string; label: string; topic: string; size: number; confidence: number };
export type ObservatoryData = {
  filters: Record<string, unknown>;
  sample: { papers: number; questions: number; evidence_strength: string; evidence_text: string };
  papers: { id: string; label: string; t: number; session: string | null; offered_marks: number; answerable_marks: number; questions: number }[];
  units: Record<string, string>;
  timeline: { paper_id: string; label: string; units: Record<string, number> }[];
  matrix: { topic: string; label: string; unit: number | null; cells: { paper_id: string; marks: number }[] }[];
  marks_distribution: { marks: number; count: number }[];
  unit_distribution: { unit: number; label: string; marks: number }[];
  intent_trends: ({ year: number } & Record<string, number>)[];
  emerging: { topic: string; label: string; recent_rate: number; overall_rate: number }[];
  gaps: { topic: string; label: string; papers_since_last: number; last_seen: string }[];
  gap_note: string;
  never_seen: { topic: string; label: string }[];
  repeated_families: { family: string; topic: string; label: string; count: number; papers: number; examples: { id: string; text: string; paper: string }[] }[];
  structure: { paper_id: string; label: string; sections: Record<string, { questions: number; marks: number }> }[];
  structure_variants: { sections: Record<string, number>; papers: string[] }[];
  stats: Record<string, Partial<TopicStats>>;
  all_years: number[];
  current_topics: string[];
};
export type TopicDetail = {
  topic: Topic; questions: QuestionRow[];
  families: { key: string; label: string; confidence: number; members: string[] }[];
  relationships: { other: string; other_label: string; direction: "in" | "out"; kind: string; verified: boolean; evidence: Record<string, unknown> }[];
  drift: DriftChange[]; analysis_version: number;
};
export type Fingerprint = {
  question: QuestionRow; concept: string | null; intent: string | null; command_verbs: string[]; answer_depth: string | null; marks: number | null;
  topics: QuestionRow["topics"];
  assignment_evidence: { topic: string; weight: number; confidence: number; primary: boolean; method: string; evidence: { keywords?: string[]; similarity?: number; keyword_score?: number; combined?: number } }[];
  variations: (QuestionRow & { similarity?: number })[]; similar: (QuestionRow & { similarity?: number })[]; similarity_note: string;
  source: { paper_id: string; paper: string; page: number | null; number: string; bbox: number[] | null };
};
export type ReplayPaper = {
  paper: { id: string; label: string }; train_papers: string[]; k: number;
  prioritised: { topic: string; label: string; score: number; appeared: boolean; marks: number }[];
  actual_topics: { topic: string; label: string; marks: number; rank: number | null }[];
  missed: { topic: string; label: string; marks: number; rank: number | null }[];
  metrics: Record<string, MetricSet>; questions: QuestionRow[]; caveat: string;
};
export type FuturesResult = {
  scenarios: number; mean_coverage: number; p10: number; p50: number; p90: number; histogram: number[];
  robust_additions: { topic: string; gain: number; hours: number; gain_per_hour: number; label: string }[];
  most_uncovered: { topic: string; label: string; scenarios: number }[];
  sample: { marks: number; alternatives: string[] }[][]; label: string; historical_coverage: number; prep_hours: number; labels: Record<string, string>;
};
export type CopilotReply = {
  blocks: { kind: "fact" | "suggestion" | "answer" | "warning" | string; text: string; questions?: { id: string; text: string; marks: number | null; paper: string; page: number | null; number: string }[];
    citations?: { type: string; label: string; link?: string; text?: string; page?: number | null }[] }[];
  actions: { type: string; label: string; params: Record<string, unknown>; requires_confirmation: boolean }[];
  context: Record<string, unknown>; engine: string;
};
export type WarRoom = {
  exam_date: string | null; days_remaining: number | null; next_action: { kind: string; text: string; link: string } | null;
  groups: { unit: string; topics: { key: string; label: string; score: number; mastery: number }[] }[];
  essential_definitions: { id: string; text: string; topic: string }[];
  long_answers: { id: string; text: string; marks: number; paper: string; topic: string }[];
  formula_questions: { id: string; text: string; topic: string }[];
  uncovered: { key: string; label: string }[]; flashcards_due: number;
  emergency_plan: { topic: string; label: string; minutes: number; focus: string }[]; wellbeing: string;
};
