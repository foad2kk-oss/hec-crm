"use client";

import useSWR from "swr";
import { getJson, sendJson } from "@/lib/http";
import type { Task, TaskStatus } from "@/types/database";

export function useTasks() {
  const { data, isLoading, mutate } = useSWR<Task[]>("/api/tasks", getJson);
  return { tasks: data ?? [], isLoading, mutate };
}

export interface TaskInput {
  title: string;
  description: string | null;
  assigned_to: string | null;
  client_id: string | null;
  due_date: string | null;
  priority: string;
}

export const createTask = (values: TaskInput) => sendJson<Task>("/api/tasks", "POST", values);

// The API keeps status and progress consistent, so each call only needs to send the one that changed.
export const updateTaskProgress = (id: string, progress: number) => sendJson(`/api/tasks/${id}`, "PATCH", { progress });

export const updateTaskStatus = (id: string, status: TaskStatus) => sendJson(`/api/tasks/${id}`, "PATCH", { status });

export const deleteTask = (id: string) => sendJson(`/api/tasks/${id}`, "DELETE");
