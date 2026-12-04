import { NextResponse } from "next/server";
import { AiNotConfiguredError, AiProviderError, AiQuotaExceededError } from "./clients";

/** Maps AI-provider failures to a status code + message the UI can show verbatim. */
export function aiErrorResponse(err: unknown, fallbackMessage = "AI request failed") {
  if (err instanceof AiNotConfiguredError) return NextResponse.json({ error: err.message }, { status: 501 });
  if (err instanceof AiQuotaExceededError) return NextResponse.json({ error: err.message }, { status: 429 });
  if (err instanceof AiProviderError) return NextResponse.json({ error: err.message }, { status: 502 });
  console.error(err);
  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}
