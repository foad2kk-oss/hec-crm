"use client";

import useSWR from "swr";
import { getJson, sendJson } from "@/lib/http";
import type { Notification } from "@/types/database";

export function useNotifications() {
  // Polls every 30s — replaces Supabase Realtime. Plenty for a handful of internal users.
  const { data, mutate } = useSWR<Notification[]>("/api/notifications", getJson, { refreshInterval: 30_000 });

  const unreadCount = (data ?? []).filter((n) => !n.read).length;

  async function markAsRead(id: string) {
    await sendJson("/api/notifications", "PATCH", { ids: [id] });
    mutate();
  }

  async function markAllAsRead() {
    if (unreadCount === 0) return;
    await sendJson("/api/notifications", "PATCH", { all: true });
    mutate();
  }

  return { notifications: data ?? [], unreadCount, markAsRead, markAllAsRead, mutate };
}
