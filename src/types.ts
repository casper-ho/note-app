export type Theme = "light" | "dark";

export interface User {
  id: string;
  username: string;
  avatarUrl: string | null;
  createdAt: string;
}

export interface Note {
  id: string;
  userId?: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface Folder {
  id: string;
  name: string;
  noteIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AppMetadata {
  notebookName: string;
  folders: Folder[];
  trash: {
    noteIds: string[];
    folders: Folder[];
  };
  pinned: {
    noteIds: string[];
    folderIds: string[];
  };
}
