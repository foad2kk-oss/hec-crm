import { AiProviderError, AiQuotaExceededError } from "./clients";
import { SYSTEM_PROMPT, type DiscoveredLeadCandidate } from "./discovery-agent";

/**
 * Zero-cost discovery engine: Tavily searches the web (free plan: 1,000 searches/month, no card) and
 * Google's Gemini free tier extracts structured leads from the results. Used automatically by the
 * "Run discovery" button when both TAVILY_API_KEY and GEMINI_API_KEY are set; otherwise the paid
 * OpenAI web_search engine is used.
 *
 * Note: on Gemini's free tier, Google may use the prompts to improve its products. We only send public
 * web-search snippets (no CRM data), but mention it if that matters to you.
 */

export const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash-lite";

export function freeEngineConfigured() {
  return Boolean(process.env.TAVILY_API_KEY && process.env.GEMINI_API_KEY);
}

interface TavilyResult {
  title: string;
  url: string;
  content: string;
}

async function tavilySearch(query: string): Promise<TavilyResult[]> {
  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.TAVILY_API_KEY}` },
    body: JSON.stringify({ query, search_depth: "basic", max_results: 6, time_range: "month", include_answer: false }),
  });
  // 429 = rate limit; 432/433 = plan or pay-as-you-go limit reached (the free 1,000 monthly credits are used up).
  if ([429, 432, 433].includes(res.status)) {
    throw new AiQuotaExceededError(`Tavily free search quota reached (HTTP ${res.status})`);
  }
  if (!res.ok) throw new AiProviderError(`Tavily search failed (HTTP ${res.status}) — check TAVILY_API_KEY`);
  const data = (await res.json()) as { results?: TavilyResult[] };
  return data.results ?? [];
}

async function geminiExtract(query: string, results: TavilyResult[]): Promise<DiscoveredLeadCandidate[]> {
  const today = new Date().toISOString().slice(0, 10);
  const material = results
    .map((r, i) => `[${i + 1}] ${r.title}\nURL: ${r.url}\n${r.content.slice(0, 900)}`)
    .join("\n\n");

  const prompt = `Today is ${today}. Search query: "${query}".

Below are web search results. Extract leads ONLY from what these results actually say — never add facts from memory.
Rules:
- "source_link" MUST be exactly one of the URLs listed below.
- Skip results that are old (clearly before ${today.slice(0, 4)}), generic overviews, or not about a specific company/tender.
- If the date of the news is not visible, lower confidence_score and say so in ai_summary.
- Fields: company, project, location, source_link, estimated_project_size, industry, investment_value (number in SAR or null), confidence_score (0-100), ai_summary (2-3 Arabic sentences), suggested_action (1 Arabic sentence).
- Return JSON: { "leads": [...] }, or { "leads": [] } if nothing qualifies.

SEARCH RESULTS:
${material}`;

  const model = encodeURIComponent(GEMINI_MODEL);
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
    }),
  });
  if (res.status === 429) throw new AiQuotaExceededError("Gemini free-tier rate limit reached (HTTP 429)");
  if (!res.ok) throw new AiProviderError(`Gemini request failed (HTTP ${res.status}) — check GEMINI_API_KEY / GEMINI_MODEL`);

  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return [];
  try {
    const parsed = JSON.parse(match[0]) as { leads?: DiscoveredLeadCandidate[] };
    const allowed = new Set(results.map((r) => r.url));
    // Drop anything whose link isn't one of the real search results — guards against invented sources.
    return (Array.isArray(parsed.leads) ? parsed.leads : []).filter((l) => l.company && l.source_link && allowed.has(l.source_link));
  } catch {
    return [];
  }
}

export async function runDiscoveryQueryFree(query: string): Promise<DiscoveredLeadCandidate[]> {
  const results = await tavilySearch(query);
  if (results.length === 0) return [];
  return geminiExtract(query, results);
}
