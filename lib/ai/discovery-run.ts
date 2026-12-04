import { AiNotConfiguredError, AiQuotaExceededError } from "./clients";
import { DISCOVERY_QUERIES, runDiscoveryQuery, type DiscoveredLeadCandidate } from "./discovery-agent";
import { freeEngineConfigured, miniEngineConfigured, runDiscoveryQueryFree } from "./discovery-free";

export type DiscoveryEngine = "free" | "mini" | "openai" | "none";

export function discoveryEngine(): DiscoveryEngine {
  if (freeEngineConfigured()) return "free"; // Tavily + Gemini free tiers: no OpenAI spend
  if (miniEngineConfigured()) return "mini"; // Tavily search + small OpenAI model: ~0.4 cent per click
  if (process.env.OPENAI_API_KEY) return "openai"; // paid web_search tool
  return "none";
}

/** How many of the ~39 queries one click runs. Keeps cost, free-tier quotas and serverless time limits in check. */
export function discoveryBatchSize() {
  const n = Number(process.env.DISCOVERY_BATCH_SIZE);
  return Number.isInteger(n) && n > 0 ? Math.min(n, DISCOVERY_QUERIES.length) : 8;
}

export interface BatchResult {
  engine: DiscoveryEngine;
  results: { query: string; leads: DiscoveredLeadCandidate[] }[];
  nextOffset: number;
  /** Set when the run stopped early (quota/rate limit). Leads found before that are still returned. */
  stoppedEarly: string | null;
}

/**
 * Runs the next batch of discovery queries, starting at `offset` and wrapping around the list, so repeated
 * clicks cycle through every source instead of re-running the same ones. A few queries run in parallel.
 */
export async function runDiscoveryBatch(offset: number): Promise<BatchResult> {
  const engine = discoveryEngine();
  if (engine === "none") throw new AiNotConfiguredError();

  const total = DISCOVERY_QUERIES.length;
  const size = discoveryBatchSize();
  const start = ((offset % total) + total) % total;
  const queries = Array.from({ length: size }, (_, i) => DISCOVERY_QUERIES[(start + i) % total]);
  const run = engine === "free" || engine === "mini" ? runDiscoveryQueryFree : runDiscoveryQuery;

  const results: BatchResult["results"] = [];
  // `as` keeps TypeScript from narrowing this to `null`, since it is assigned inside the worker closures.
  let stoppedEarly = null as string | null;
  let firstError = null as unknown;
  const concurrency = 3;
  let cursor = 0;

  async function worker() {
    while (cursor < queries.length && !stoppedEarly) {
      const query = queries[cursor++];
      try {
        results.push({ query, leads: await run(query) });
      } catch (err) {
        if (err instanceof AiQuotaExceededError) {
          stoppedEarly = err.message;
          return;
        }
        firstError ??= err; // one failed query shouldn't sink the batch, but remember why it failed
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, queries.length) }, worker));

  // If nothing at all succeeded, surface the real reason (bad key, quota...) instead of a silent "0 leads".
  if (results.length === 0) {
    if (stoppedEarly) throw new AiQuotaExceededError(stoppedEarly);
    if (firstError) throw firstError;
  }

  return { engine, results, nextOffset: (start + size) % total, stoppedEarly };
}

const text = (v: unknown, max = 2000): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
};
const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/[,s]/g, ""));
  return Number.isFinite(n) ? n : null;
};

/** Models sometimes return words or odd types ("sixty", "N/A"); coerce everything so one bad row can't break the insert. */
export function sanitizeLead(lead: DiscoveredLeadCandidate) {
  const confidence = num(lead.confidence_score);
  const value = num(lead.investment_value);
  return {
    company: text(lead.company, 300),
    project: text(lead.project, 500),
    location: text(lead.location, 300),
    source_link: text(lead.source_link, 1000),
    estimated_project_size: text(lead.estimated_project_size, 300),
    industry: text(lead.industry, 200),
    investment_value: value !== null && value >= 0 && value < 1e15 ? value : null,
    confidence_score: confidence === null ? 50 : Math.max(0, Math.min(100, Math.round(confidence))),
    ai_summary: text(lead.ai_summary, 4000) ?? "",
    suggested_action: text(lead.suggested_action, 1000) ?? "",
  };
}
