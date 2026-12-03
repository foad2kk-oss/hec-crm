"use client";

import useSWR from "swr";
import { getJson, sendJson } from "@/lib/http";
import type { Meeting, MeetingActionItem } from "@/types/database";

export function useMeetings() {
  const { data, isLoading, mutate } = useSWR<Meeting[]>("/api/meetings", getJson);
  return { meetings: data ?? [], isLoading, mutate };
}

export function useMeeting(id: string | undefined) {
  const { data, isLoading, mutate } = useSWR<Meeting | null>(id ? `/api/meetings/${id}` : null, getJson);
  return { meeting: data, isLoading, mutate };
}

export interface MeetingInput {
  title: string;
  client_id: string | null;
  starts_at: string;
  ends_at: string;
  location: string | null;
  agenda: string | null;
  assigned_engineer_id: string | null;
  attendees: { name: string; email?: string }[];
}

export async function createMeeting(values: MeetingInput) {
  const meeting = await sendJson<Meeting>("/api/meetings", "POST", values);
  // Mirror to Google Calendar when the user has connected it; ignore failures (not connected is fine).
  sendJson("/api/calendar/sync", "POST", { meetingId: meeting.id }).catch(() => {});
  return meeting;
}

export const updateMeeting = (id: string, values: Partial<MeetingInput> & { minutes?: string }) =>
  sendJson<Meeting>(`/api/meetings/${id}`, "PATCH", values);

export const deleteMeeting = (id: string) => sendJson(`/api/meetings/${id}`, "DELETE");

export const addActionItem = (meetingId: string, description: string, assignedTo: string | null, dueDate: string | null) =>
  sendJson<MeetingActionItem>(`/api/meetings/${meetingId}/action-items`, "POST", {
    description,
    assigned_to: assignedTo,
    due_date: dueDate,
  });

export const toggleActionItem = (id: string, done: boolean) => sendJson(`/api/action-items/${id}`, "PATCH", { done });
