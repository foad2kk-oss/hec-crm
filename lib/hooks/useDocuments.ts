"use client";

import useSWR from "swr";
import { getJson, sendForm, sendJson } from "@/lib/http";
import type { AppDocument, DocumentType } from "@/types/database";

type DocumentRow = AppDocument & { client?: { company_name: string } | null };

export function useDocuments() {
  const { data, isLoading, mutate } = useSWR<DocumentRow[]>("/api/documents", getJson);
  return { documents: data ?? [], isLoading, mutate };
}

function documentForm(file: Blob, fileName: string, clientId: string | null, name: string, type: DocumentType) {
  const form = new FormData();
  form.append("file", file, fileName);
  form.append("name", name);
  form.append("type", type);
  if (clientId) form.append("client_id", clientId);
  return form;
}

export const uploadDocument = (file: File, clientId: string | null, name: string, type: DocumentType) =>
  sendForm<AppDocument>("/api/documents", documentForm(file, file.name, clientId, name, type));

/** Saves a client-side generated PDF (proposal, profile, minutes) into the document library. */
export const saveGeneratedPdf = (blob: Blob, clientId: string, name: string, type: DocumentType) =>
  sendForm<AppDocument>("/api/documents", documentForm(blob, `${name}.pdf`, clientId, `${name}.pdf`, type));

/** URL that streams the stored file (requires the signed-in session cookie). */
export const fileUrl = (fileId: string) => `/api/files/${fileId}`;

export const deleteDocument = (id: string) => sendJson(`/api/documents/${id}`, "DELETE");
