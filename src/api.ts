import type { Note, User } from "./types";

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(payload.error || `请求失败 (${response.status})`, response.status);
  }
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
}

export const api = {
  me: () => request<{ user: User }>("/api/me"),
  login: (username: string, password: string) =>
    request<{ user: User }>("/api/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  register: (username: string, password: string) =>
    request<{ user: User }>("/api/register", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  resetPassword: (username: string, password: string) =>
    request<void>("/api/reset-password", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  logout: () => request<void>("/api/logout", { method: "POST" }),
  rename: (username: string) =>
    request<{ user: User }>("/api/me", {
      method: "PUT",
      body: JSON.stringify({ username }),
    }),
  updateAvatar: (avatarUrl: string | null) =>
    request<{ user: User }>("/api/me/avatar", {
      method: "PUT",
      body: JSON.stringify({ avatarUrl }),
    }),
  listNotes: () => request<{ notes: Note[] }>("/api/notes"),
  createNote: (note: Note) =>
    request<{ note: Note }>("/api/notes", {
      method: "POST",
      body: JSON.stringify(note),
    }),
  updateNote: (note: Note) =>
    request<{ note: Note }>(`/api/notes/${encodeURIComponent(note.id)}`, {
      method: "PUT",
      body: JSON.stringify({ title: note.title, content: note.content }),
    }),
  deleteNote: (id: string) =>
    request<void>(`/api/notes/${encodeURIComponent(id)}`, { method: "DELETE" }),
};
