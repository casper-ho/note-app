import type { AppMetadata, Folder, Note, Theme } from "./types";

export const TRASH_ID = "__trash__";

export const emptyMetadata = (): AppMetadata => ({
  notebookName: "我的笔记",
  folders: [],
  trash: { noteIds: [], folders: [] },
  pinned: { noteIds: [], folderIds: [] },
});

export function createNote(title = "新笔记"): Note {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    title,
    content: "",
    createdAt: now,
    updatedAt: now,
  };
}

export function createFolder(name: string, noteIds: string[] = []): Folder {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    name: normalizeFolderName(name),
    noteIds: [...new Set(noteIds)],
    createdAt: now,
    updatedAt: now,
  };
}

export function normalizeTitle(note: Pick<Note, "title">): string {
  return note.title.trim() || "无标题笔记";
}

export function normalizeFolderName(name: string): string {
  return name.trim() || "新文件夹";
}

export function preview(note: Pick<Note, "content">): string {
  return note.content.replace(/\s+/g, " ").trim() || "暂无内容";
}

export function countWords(text: string): number {
  const chineseChars = text.match(/[\u4e00-\u9fa5]/g) ?? [];
  const latinWords = text
    .replace(/[\u4e00-\u9fa5]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return chineseChars.length + latinWords.length;
}

export function formatSavedStatus(savedAt: string | Date): string {
  const date = savedAt instanceof Date ? savedAt : new Date(savedAt);
  if (Number.isNaN(date.getTime())) return "已保存";
  return `已保存 ${date.toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  })}`;
}

export function getNextSequentialName(names: string[], baseName: string): string {
  const escaped = baseName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^${escaped}(\\d+)$`);
  const indexes = names
    .map((name) => {
      const value = name.trim();
      if (value === baseName) return 0;
      const match = value.match(pattern);
      return match ? Number(match[1]) : null;
    })
    .filter((index): index is number => Number.isInteger(index));
  return indexes.length ? `${baseName}${Math.max(...indexes) + 1}` : baseName;
}

export function filterNotes(notes: Note[], query: string): Note[] {
  const keyword = query.trim().toLocaleLowerCase();
  const sorted = [...notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return keyword
    ? sorted.filter((note) => `${note.title} ${note.content}`.toLocaleLowerCase().includes(keyword))
    : sorted;
}

export function sortWithPinned<T extends { id: string; updatedAt: string }>(
  items: T[],
  pinnedIds: string[],
): T[] {
  const pinned = new Set(pinnedIds);
  return [...items].sort((a, b) => {
    const pinDelta = Number(pinned.has(b.id)) - Number(pinned.has(a.id));
    return pinDelta || b.updatedAt.localeCompare(a.updatedAt);
  });
}

export function togglePinnedId(pinnedIds: string[], id: string): string[] {
  const pinned = new Set(pinnedIds);
  pinned.has(id) ? pinned.delete(id) : pinned.add(id);
  return [...pinned];
}

export function getLooseNotes(notes: Note[], folders: Folder[]): Note[] {
  const assigned = new Set(folders.flatMap((folder) => folder.noteIds));
  return notes.filter((note) => !assigned.has(note.id));
}

export function moveNotesToFolder(folders: Folder[], targetId: string, noteIds: string[]): Folder[] {
  const moving = [...new Set(noteIds)];
  const movingSet = new Set(moving);
  const now = new Date().toISOString();
  return folders.map((folder) => {
    const remaining = folder.noteIds.filter((id) => !movingSet.has(id));
    return folder.id === targetId
      ? { ...folder, noteIds: [...moving, ...remaining], updatedAt: now }
      : { ...folder, noteIds: remaining };
  });
}

export function normalizeTheme(value: string | null): Theme {
  return value === "dark" ? "dark" : "light";
}

export function loadMetadata(storage: Storage, userId: string): AppMetadata {
  try {
    const value = JSON.parse(storage.getItem(`xiaowang-notes:${userId}`) || "null") as Partial<AppMetadata> | null;
    if (!value) return emptyMetadata();
    return {
      notebookName: typeof value.notebookName === "string" && value.notebookName.trim()
        ? value.notebookName.trim()
        : "我的笔记",
      folders: Array.isArray(value.folders) ? value.folders : [],
      trash: {
        noteIds: Array.isArray(value.trash?.noteIds) ? value.trash.noteIds : [],
        folders: Array.isArray(value.trash?.folders) ? value.trash.folders : [],
      },
      pinned: {
        noteIds: Array.isArray(value.pinned?.noteIds) ? value.pinned.noteIds : [],
        folderIds: Array.isArray(value.pinned?.folderIds) ? value.pinned.folderIds : [],
      },
    };
  } catch {
    return emptyMetadata();
  }
}

export function saveMetadata(storage: Storage, userId: string, metadata: AppMetadata): void {
  storage.setItem(`xiaowang-notes:${userId}`, JSON.stringify(metadata));
}
