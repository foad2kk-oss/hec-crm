"use client";

import useSWR from "swr";
import { getJson } from "@/lib/http";
import type { DashboardKpis, PipelineStage } from "@/types/database";

interface DashboardData {
  kpis: DashboardKpis | null;
  funnel: { current_stage: PipelineStage; count: number }[];
  bySource: { lead_source: string; count: number }[];
  byCity: { city: string; count: number }[];
  byIndustry: { industry: string; count: number }[];
  engineerPerf: {
    engineer_id: string;
    full_name: string;
    total_assigned: number;
    won_count: number;
    won_revenue: number;
    win_rate_pct: number;
  }[];
  upcomingFollowups: { id: string; company_name: string; next_followup: string }[];
}

export function useDashboardData() {
  const { data } = useSWR<DashboardData>("/api/dashboard", getJson);
  return {
    kpis: data?.kpis,
    funnel: data?.funnel ?? [],
    bySource: data?.bySource ?? [],
    byCity: data?.byCity ?? [],
    byIndustry: data?.byIndustry ?? [],
    engineerPerf: data?.engineerPerf ?? [],
    upcomingFollowups: data?.upcomingFollowups ?? [],
  };
}
