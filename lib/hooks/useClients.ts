"use client";

import useSWR from "swr";
import { getJson, sendJson } from "@/lib/http";
import type { Client } from "@/types/database";
import type { ClientFormValues } from "@/lib/validations/client";

export function useClients() {
  const { data, isLoading, mutate } = useSWR<Client[]>("/api/clients", getJson);
  return { clients: data ?? [], isLoading, mutate };
}

export function useClient(id: string | undefined) {
  const { data, isLoading, mutate } = useSWR<Client | null>(id ? `/api/clients/${id}` : null, getJson);
  return { client: data, isLoading, mutate };
}

// The form sends "" for untouched inputs; the API converts those to null.
export const createClientRecord = (values: ClientFormValues) => sendJson<Client>("/api/clients", "POST", values);

export const updateClientRecord = (id: string, values: Partial<ClientFormValues>) =>
  sendJson<Client>(`/api/clients/${id}`, "PATCH", values);

export const deleteClientRecord = (id: string) => sendJson(`/api/clients/${id}`, "DELETE");

export const updateClientStage = (id: string, stage: string) => sendJson(`/api/clients/${id}/stage`, "POST", { stage });
