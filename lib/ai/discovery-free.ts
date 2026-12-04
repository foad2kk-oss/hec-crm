import { AiNotConfiguredError, AiProviderError, AiQuotaExceededError, getOpenAI, rethrowIfQuotaError } from "./clients";
import { SYSTEM_PROMPT, type DiscoveredLeadCandidate } from "./discovery-agent";

const RETRY_HINT = "Wait about a minute and click again — everything found so far is saved.";

/**
 * Low-cost discovery engines. Tavily searches the web (free plan: 1,000 searches/month, no card), then a
 * small model turns the search snippets into structured leads:
 *  - Groq free tier    -> $0   (used when GROQ_API_KEY is set; no card needed)
 *  - Gemini free tier  -> $0   (used when GEMINI_API_KEY is set)
 *  - OpenAI gpt-4o-mini -> about 0.4 cent per click (used when only OPENAI_API_KEY is set)
 * Neither uses OpenAI's expensive web_search tool.
 *
 * Note: on Gemini's free tier, Google may use the prompts to improve its products. We only send public
 * web-search snippets (no CRM data), but mention it if that matters to you.
 */

/** Groq's free tier gives each model its own tokens-per-minute bucket, so we fall through the list on a 429. */
export const GROQ_MODELS = (process.env.GROQ_MODELS || "openai/gpt-oss-120b,openai/gpt-oss-20b").split(",").map((m) => m.trim()).filter(Boolean);
export const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash-lite";
/** Cheap OpenAI model used only to read search snippets (not the paid web_search tool). */
export const MINI_MODEL = process.env.DISCOVERY_OPENAI_MODEL || "gpt-4o-mini";

/** Tavily search + a free-tier extractor (Groq or Gemini) = $0. */
export function freeEngineConfigured() {
  return Boolean(process.env.TAVILY_API_KEY && (process.env.GROQ_API_KEY || process.env.GEMINI_API_KEY));
}

/** Tavily search (free) + a small OpenAI model to read the results = a fraction of a cent per click. */
export function miniEngineConfigured() {
  return Boolean(process.env.TAVILY_API_KEY && process.env.OPENAI_API_KEY);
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
    throw new AiQuotaExceededError(`Tavily free search quota reached (HTTP ${res.status})`, RETRY_HINT);
  }
  if (!res.ok) throw new AiProviderError(`Tavily search failed (HTTP ${res.status}) — check TAVILY_API_KEY`);
  const data = (await res.json()) as { results?: TavilyResult[] };
  return data.results ?? [];
}

function buildPrompt(query: string, results: TavilyResult[]) {
  const today = new Date().toISOString().slice(0, 10);
  const material = results
    .map((r, i) => `[${i + 1}] ${r.title}\nURL: ${r.url}\n${r.content.slice(0, 600)}`)
    .join("\n\n");

  return `Today is ${today}. Search query: "${query}".

Below are web search results. Extract leads ONLY from what these results actually say — never add facts from memory.
Rules:
- "source_link" MUST be exactly one of the URLs listed below.
- Skip results that are old (clearly before ${today.slice(0, 4)}), generic overviews, or not about a specific company/tender.
- If the date of the news is not visible, lower confidence_score and say so in ai_summary.
- Fields: company, project, location, source_link, estimated_project_size, industry, investment_value (number in SAR or null), confidence_score (0-100), ai_summary (2-3 Arabic sentences), suggested_action (1 Arabic sentence).
- Return JSON: { "leads": [...] }, or { "leads": [] } if nothing qualifies.

SEARCH RESULTS:
${material}`;
}

/** Parses the model output and drops anything whose link isn't one of the real search results (no invented sources). */
function parseLeads(text: string, results: TavilyResult[]): DiscoveredLeadCandidate[] {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return [];
  try {
    const parsed = JSON.parse(match[0]) as { leads?: DiscoveredLeadCandidate[] };
    const allowed = new Set(results.map((r) => r.url));
    return (Array.isArray(parsed.leads) ? parsed.leads : []).filter((l) => l.company && l.source_link && allowed.has(l.source_link));
  } catch {
    return [];
  }
}

async function geminiExtract(query: string, results: TavilyResult[]): Promise<DiscoveredLeadCandidate[]> {
  const model = encodeURIComponent(GEMINI_MODEL);
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: "user", parts: [{ text: buildPrompt(query, results) }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
    }),
  });
  if (res.status === 429) throw new AiQuotaExceededError("Gemini free-tier rate limit reached (HTTP 429)", RETRY_HINT);
  if (!res.ok) throw new AiProviderError(`Gemini request failed (HTTP ${res.status}) — check GEMINI_API_KEY / GEMINI_MODEL`);

  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  return parseLeads(text, results);
}

async function groqExtract(query: string, results: TavilyResult[]): Promise<DiscoveredLeadCandidate[]> {
  const prompt = buildPrompt(query, results);
  for (const model of GROQ_MODELS) {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: prompt },
        ],
        response_format: { type: "json_object" },
        temperature: 0.2,
        max_tokens: 2500,
        reasoning_effort: "low", // gpt-oss models: far fewer hidden reasoning tokens, so more queries fit in the per-minute limit
      }),
    });
    if (res.status === 429) continue; // this model's per-minute bucket is full: try the next one
    if (!res.ok) throw new AiProviderError(`Groq request failed (HTTP ${res.status}, ${model}) — check GROQ_API_KEY / GROQ_MODELS`);
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return parseLeads(data.choices?.[0]?.message?.content ?? "", results);
  }
  throw new AiQuotaExceededError("Groq free-tier per-minute limit reached", RETRY_HINT);
}

async function openAiExtract(query: string, results: TavilyResult[]): Promise<DiscoveredLeadCandidate[]> {
  const openai = getOpenAI();
  if (!openai) throw new AiNotConfiguredError();
  try {
    const res = await openai.chat.completions.create({
      model: MINI_MODEL,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: buildPrompt(query, results) },
      ],
      response_format: { type: "json_object" },
      temperature: 0.2,
      max_tokens: 1500,
    });
    return parseLeads(res.choices[0]?.message?.content || "", results);
  } catch (err) {
    rethrowIfQuotaError(err);
  }
}

/** Tavily search, then extraction with Groq or Gemini (free) when configured, otherwise a small OpenAI model. */
export async function runDiscoveryQueryFree(query: string): Promise<DiscoveredLeadCandidate[]> {
  const results = await tavilySearch(query);
  if (results.length === 0) return [];
  if (process.env.GROQ_API_KEY) return groqExtract(query, results);
  if (process.env.GEMINI_API_KEY) return geminiExtract(query, results);
  return openAiExtract(query, results);
}
