"use client";

import useSWR from "swr";
import { getJson, sendJson } from "@/lib/http";
import type { Client, DiscoveredLead } from "@/types/database";

export function useDiscoveredLeads() {
  const { data, isLoading, mutate } = useSWR<DiscoveredLead[]>("/api/discovered-leads", getJson);
  return { leads: data ?? [], isLoading, mutate };
}

/** Creates the client server-side, marks the lead converted, then asks AI to score it (best effort). */
export async function convertDiscoveredLead(lead: DiscoveredLead) {
  const client = await sendJson<Pick<Client, "id">>(`/api/discovered-leads/${lead.id}/convert`, "POST");
  sendJson("/api/leads/score", "POST", { clientId: client.id }).catch(() => {});
  return client;
}

export const dismissDiscoveredLead = (id: string) => sendJson(`/api/discovered-leads/${id}`, "PATCH", { status: "dismissed" });
