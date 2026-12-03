/** Small fetch helpers used by the client-side hooks. Throws an Error carrying the API's message. */

export async function api<T = unknown>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (res.status === 401 && typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
    // Session expired — go back to the login page instead of showing a confusing error.
    window.location.href = "/login";
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error((data as { error?: string } | null)?.error || `Request failed (${res.status})`);
  return data as T;
}

export const getJson = <T>(url: string) => api<T>(url);

export const sendJson = <T = unknown>(url: string, method: "POST" | "PATCH" | "DELETE", body?: unknown) =>
  api<T>(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

export const sendForm = <T = unknown>(url: string, form: FormData) => api<T>(url, { method: "POST", body: form });
