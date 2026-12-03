"use client";

import useSWR from "swr";
import { getJson } from "@/lib/http";
import type { Profile } from "@/types/database";

export function useProfile() {
  const { data, error, isLoading, mutate } = useSWR<Profile | null>("/api/profiles?me=1", getJson);
  return { profile: data, isLoading, error, mutate };
}

export function useEngineers() {
  const { data } = useSWR<Profile[]>("/api/profiles", getJson);
  return data ?? [];
}
