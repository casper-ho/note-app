import { ChangeEvent, FormEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { api, ApiError } from "./api";
import { getAvatarUrl, prepareAvatar } from "./avatar";
import {
  countWords,
  createFolder,
  createNote,
  filterNotes,
  formatSavedStatus,
  getLooseNotes,
  getNextSequentialName,
  loadMetadata,
  moveNotesToFolder,
  normalizeFolderName,
  normalizeTheme,
  normalizeTitle,
  preview,
  saveMetadata,
  sortWithPinned,
  togglePinnedId,
  TRASH_ID,
} from "./core";
import type { AppMetadata, Folder, Note, Theme, User } from "./types";

type Screen = "list" | "editor";
type AuthMode = "login" | "register" | "reset";

function AvatarImage({ user, className }: { user: User; className: string }) {
  return <img className={className} src={getAvatarUrl(user)} alt={`${user.username}的头像`} />;
}

function AuthScreen({ onAuthenticated }: { onAuthenticated: (user: User, isNewUser: boolean) => void }) {
  const [mode, setMode] = useState<AuthMode>("login");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const username = String(data.get("username") || "").trim();
    const password = String(data.get("password") || "");
    const confirmPassword = String(data.get("confirmPassword") || "");
    setError("");
    setMessage("");
    if (!username || !password) {
      setError("请输入用户名和密码");
      return;
    }
    if (username.length < 3 || password.length < 6) {
      setError("用户名或密码格式不正确");
      return;
    }
    if (mode === "reset" && password !== confirmPassword) {
      setError("两次输入的密码不一致");
      return;
    }
    setBusy(true);
    try {
      if (mode === "reset") {
        await api.resetPassword(username, password);
        setMode("login");
        setMessage("密码已重置，请使用新密码登录");
        return;
      }
      const result = mode === "login"
        ? await api.login(username, password)
        : await api.register(username, password);
      onAuthenticated(result.user, mode === "register");
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "请求失败";
      setError(
        message === "Invalid username or password" ? "用户名或密码错误"
          : message === "Username already exists" ? "用户名已被占用"
            : mode === "reset" ? "密码重置失败，请稍后再试"
              : "暂时无法登录，请稍后再试",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <div className="auth-mark">H</div>
        <p className="eyebrow">HNOTE</p>
        <h1>
          {mode === "login" ? "欢迎回来" : mode === "register" ? "创建你的笔记空间" : "重置密码"}
        </h1>
        <p className="auth-intro">
          {mode === "reset" ? "输入用户名并设置一个新的登录密码。" : "安静、快速地记下每个稍纵即逝的想法。"}
        </p>
        <form onSubmit={submit} noValidate>
          <label>
            用户名
            <input name="username" required minLength={3} autoComplete="username" placeholder="至少 3 个字符" />
          </label>
          <label>
            密码
            <input
              name="password"
              type="password"
              required
              minLength={6}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              placeholder="至少 6 个字符"
            />
          </label>
          {mode === "reset" && (
            <label>
              确认新密码
              <input
                name="confirmPassword"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                placeholder="再次输入新密码"
              />
            </label>
          )}
          <div className="form-error" role="alert">{error}</div>
          {message && <div className="form-success" role="status">{message}</div>}
          <button className="primary wide" disabled={busy} type="submit">
            {busy ? "请稍候…" : mode === "login" ? "登录" : mode === "register" ? "注册" : "重置密码"}
          </button>
        </form>
        {mode === "login" && (
          <button className="text-button auth-switch auth-reset" onClick={() => {
            setMode("reset");
            setError("");
            setMessage("");
          }}>忘记密码？</button>
        )}
        <button className="text-button auth-switch" onClick={() => {
          setMode(mode === "register" ? "login" : mode === "reset" ? "login" : "register");
          setError("");
          setMessage("");
        }}>
          {mode === "login" ? "没有账号？创建一个" : "返回登录"}
        </button>
      </section>
    </main>
  );
}

function AvatarSetupScreen({
  user,
  required,
  onSaved,
  onContinue,
  onCancel,
}: {
  user: User;
  required: boolean;
  onSaved: (user: User) => void;
  onContinue: () => void;
  onCancel?: () => void;
}) {
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user.avatarUrl);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function chooseAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    try {
      setAvatarUrl(await prepareAvatar(file));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "无法处理这张图片");
    }
  }

  async function save(nextAvatarUrl: string | null) {
    setError("");
    setBusy(true);
    try {
      const result = nextAvatarUrl === user.avatarUrl
        ? { user }
        : await api.updateAvatar(nextAvatarUrl);
      onSaved(result.user);
      onContinue();
    } catch {
      setError("头像保存失败，请稍后再试");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="avatar-setup-shell">
      <section className="avatar-setup-panel">
        <p className="eyebrow">HNOTE</p>
        <h1>{required ? "设置你的头像" : "更换头像"}</h1>
        <p>选择一张喜欢的图片。图片会自动居中裁剪并压缩，原始文件不会上传。</p>
        <img className="avatar-preview" src={avatarUrl || getAvatarUrl(user)} alt="头像预览" />
        <label className="avatar-picker">
          选择图片
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={chooseAvatar} />
        </label>
        {avatarUrl && (
          <button className="text-button" type="button" onClick={() => setAvatarUrl(null)}>
            恢复默认头像
          </button>
        )}
        <div className="form-error" role="alert">{error}</div>
        <div className="avatar-setup-actions">
          {!required && onCancel && (
            <button className="secondary" type="button" onClick={onCancel} disabled={busy}>取消</button>
          )}
          {required && (
            <button className="secondary" type="button" onClick={() => void save(null)} disabled={busy}>
              使用默认头像
            </button>
          )}
          <button className="primary" type="button" onClick={() => void save(avatarUrl)} disabled={busy}>
            {busy ? "保存中…" : required ? "保存并继续" : "保存头像"}
          </button>
        </div>
      </section>
    </main>
  );
}

function NotebookNameScreen({
  initialName,
  required,
  onSave,
  onCancel,
}: {
  initialName: string;
  required: boolean;
  onSave: (name: string) => void;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(initialName);
  const normalizedName = name.trim();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!normalizedName) return;
    onSave(normalizedName.slice(0, 24));
  }

  return (
    <main className="notebook-name-shell">
      <section className="notebook-name-panel">
        <div className="auth-mark">H</div>
        <p className="eyebrow">HNOTE</p>
        <h1>{required ? "给笔记本取个名字" : "修改笔记本名称"}</h1>
        <p>这个名称会显示在左上角，你之后仍然可以修改。</p>
        <form onSubmit={submit}>
          <label htmlFor="notebookName">笔记本名称</label>
          <input
            id="notebookName"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={24}
            autoFocus
            placeholder="例如：我的灵感、工作笔记"
          />
          <div className="notebook-name-actions">
            {!required && onCancel && <button className="secondary" type="button" onClick={onCancel}>取消</button>}
            <button className="primary" type="submit" disabled={!normalizedName}>保存名称</button>
          </div>
        </form>
      </section>
    </main>
  );
}

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [notes, setNotes] = useState<Note[]>([]);
  const [metadata, setMetadata] = useState<AppMetadata | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [selecting, setSelecting] = useState(false);
  const [screen, setScreen] = useState<Screen>("list");
  const [status, setStatus] = useState("已保存");
  const [theme, setTheme] = useState<Theme>(() => normalizeTheme(localStorage.getItem("xiaowang-theme")));
  const [menuOpen, setMenuOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [settingAvatar, setSettingAvatar] = useState(false);
  const [avatarSetupRequired, setAvatarSetupRequired] = useState(false);
  const [namingNotebook, setNamingNotebook] = useState(false);
  const [notebookNameRequired, setNotebookNameRequired] = useState(false);
  const [error, setError] = useState("");
  const saveTimers = useRef(new Map<string, number>());
  const contentInputRef = useRef<HTMLTextAreaElement | null>(null);
  const editorScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    api.me()
      .then(({ user: currentUser }) => setUser(currentUser))
      .catch(() => setUser(null))
      .finally(() => setCheckingAuth(false));
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("xiaowang-theme", theme);
  }, [theme]);

  useEffect(() => {
    if (!user) return;
    const localMetadata = loadMetadata(localStorage, user.id);
    setMetadata(localMetadata);
    setError("");
    api.listNotes()
      .then(async ({ notes: remoteNotes }) => {
        let nextNotes = remoteNotes;
        if (!nextNotes.length) {
          const created = await api.createNote(createNote());
          nextNotes = [created.note];
        }
        setNotes(nextNotes);
        setActiveId(nextNotes[0]?.id ?? null);
      })
      .catch(() => setError("无法读取笔记，请检查本地服务后重试"));
  }, [user?.id]);

  useEffect(() => {
    if (user && metadata) saveMetadata(localStorage, user.id, metadata);
  }, [metadata, user]);

  const deletedNoteIds = useMemo(() => new Set([
    ...(metadata?.trash.noteIds ?? []),
    ...(metadata?.trash.folders.flatMap((folder) => folder.noteIds) ?? []),
  ]), [metadata]);

  const currentFolder = useMemo(
    () => metadata?.folders.find((folder) => folder.id === folderId)
      ?? metadata?.trash.folders.find((folder) => folder.id === folderId)
      ?? null,
    [folderId, metadata],
  );
  const inTrash = folderId === TRASH_ID || Boolean(metadata?.trash.folders.some((folder) => folder.id === folderId));

  const visibleFolders = useMemo(() => {
    if (!metadata) return [];
    const folders = folderId === TRASH_ID ? metadata.trash.folders : folderId ? [] : metadata.folders;
    const matching = query
      ? folders.filter((folder) => folder.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()))
      : folders;
    return folderId === TRASH_ID ? matching : sortWithPinned(matching, metadata.pinned.folderIds);
  }, [folderId, metadata, query]);

  const visibleNotes = useMemo(() => {
    if (!metadata) return [];
    let base: Note[];
    if (folderId === TRASH_ID) {
      const looseTrash = new Set(metadata.trash.noteIds);
      base = notes.filter((note) => looseTrash.has(note.id));
    } else if (currentFolder) {
      base = notes.filter((note) => currentFolder.noteIds.includes(note.id));
    } else {
      base = getLooseNotes(notes.filter((note) => !deletedNoteIds.has(note.id)), metadata.folders);
    }
    const filtered = filterNotes(base, query);
    return inTrash ? filtered : sortWithPinned(filtered, metadata.pinned.noteIds);
  }, [currentFolder, deletedNoteIds, folderId, inTrash, metadata, notes, query]);

  const activeNote = notes.find((note) => note.id === activeId) ?? null;

  useLayoutEffect(() => {
    const input = contentInputRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${Math.max(input.scrollHeight, 360)}px`;

    const scrollArea = editorScrollRef.current;
    if (!scrollArea) return;
    if (!activeNote?.content) {
      scrollArea.scrollTop = 0;
      return;
    }
    const maxScrollTop = Math.max(0, scrollArea.scrollHeight - scrollArea.clientHeight);
    if (scrollArea.scrollTop > maxScrollTop) {
      scrollArea.scrollTop = maxScrollTop;
    }
  }, [activeNote?.content, activeId, screen]);

  useLayoutEffect(() => {
    const scrollArea = editorScrollRef.current;
    if (!scrollArea) return;
    scrollArea.scrollTop = 0;
  }, [activeId, screen]);

  useEffect(() => {
    if (!activeNote) return;
    setStatus(formatSavedStatus(activeNote.updatedAt));
  }, [activeId]);

  function patchMetadata(updater: (current: AppMetadata) => AppMetadata) {
    setMetadata((current) => current ? updater(current) : current);
  }

  function openFolder(nextFolderId: string | null) {
    setFolderId(nextFolderId);
    setQuery("");
    setSelected(new Set());
    setSelecting(false);
    const targetFolder = metadata?.folders.find((folder) => folder.id === nextFolderId)
      ?? metadata?.trash.folders.find((folder) => folder.id === nextFolderId);
    const candidate = nextFolderId === TRASH_ID
      ? notes.find((note) => metadata?.trash.noteIds.includes(note.id))
      : targetFolder
        ? notes.find((note) => targetFolder.noteIds.includes(note.id))
        : notes.find((note) => !deletedNoteIds.has(note.id));
    setActiveId(candidate?.id ?? null);
  }

  async function addNote() {
    if (!metadata) return;
    const title = getNextSequentialName(notes.map((note) => note.title), "新笔记");
    setStatus("保存中…");
    try {
      const { note } = await api.createNote(createNote(title));
      setNotes((current) => [note, ...current]);
      if (folderId && !inTrash) {
        patchMetadata((current) => ({
          ...current,
          folders: current.folders.map((folder) => folder.id === folderId
            ? { ...folder, noteIds: [note.id, ...folder.noteIds], updatedAt: note.updatedAt }
            : folder),
        }));
      } else if (inTrash) {
        setFolderId(null);
      }
      setActiveId(note.id);
      setScreen("editor");
      setStatus(formatSavedStatus(note.updatedAt));
    } catch {
      setStatus("保存失败");
    }
  }

  function updateActive(changes: Partial<Pick<Note, "title" | "content">>) {
    if (!activeNote || inTrash) return;
    const updated = { ...activeNote, ...changes, updatedAt: new Date().toISOString() };
    setNotes((current) => current.map((note) => note.id === updated.id ? updated : note));
    setStatus("保存中…");
    const existing = saveTimers.current.get(updated.id);
    if (existing) window.clearTimeout(existing);
    saveTimers.current.set(updated.id, window.setTimeout(async () => {
      try {
        const { note } = await api.updateNote(updated);
        setNotes((current) => current.map((item) => item.id === note.id ? note : item));
        setStatus(formatSavedStatus(note.updatedAt));
      } catch {
        setStatus("保存失败");
      }
    }, 450));
  }

  function toggleSelection(key: string) {
    setSelected((current) => {
      const next = new Set(current);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }

  function togglePin(kind: "note" | "folder", id: string) {
    patchMetadata((current) => {
      const key = kind === "note" ? "noteIds" : "folderIds";
      return {
        ...current,
        pinned: {
          ...current.pinned,
          [key]: togglePinnedId(current.pinned[key], id),
        },
      };
    });
  }

  function createNewFolder() {
    if (!metadata || inTrash) return;
    const folder = createFolder(getNextSequentialName(metadata.folders.map((item) => item.name), "新文件夹"));
    patchMetadata((current) => ({ ...current, folders: [folder, ...current.folders] }));
  }

  function renameFolder(folder: Folder) {
    const name = window.prompt("请输入新的文件夹名称", folder.name);
    if (name === null) return;
    patchMetadata((current) => ({
      ...current,
      folders: current.folders.map((item) => item.id === folder.id
        ? { ...item, name: normalizeFolderName(name), updatedAt: new Date().toISOString() }
        : item),
    }));
  }

  function softDelete(noteIds: string[], folderIds: string[]) {
    if (!metadata) return;
    const folderSet = new Set(folderIds);
    const deletedFolders = metadata.folders.filter((folder) => folderSet.has(folder.id));
    const nestedIds = new Set(deletedFolders.flatMap((folder) => folder.noteIds));
    const looseIds = noteIds.filter((id) => !nestedIds.has(id));
    patchMetadata((current) => ({
      ...current,
      folders: current.folders
        .filter((folder) => !folderSet.has(folder.id))
        .map((folder) => ({ ...folder, noteIds: folder.noteIds.filter((id) => !looseIds.includes(id)) })),
      trash: {
        noteIds: [...new Set([...current.trash.noteIds, ...looseIds])],
        folders: [...current.trash.folders, ...deletedFolders],
      },
      pinned: {
        noteIds: current.pinned.noteIds.filter((id) => !noteIds.includes(id) && !nestedIds.has(id)),
        folderIds: current.pinned.folderIds.filter((id) => !folderSet.has(id)),
      },
    }));
  }

  async function permanentlyDelete(noteIds: string[], folderIds: string[]) {
    if (!metadata) return;
    const folderSet = new Set(folderIds);
    const nested = metadata.trash.folders
      .filter((folder) => folderSet.has(folder.id))
      .flatMap((folder) => folder.noteIds);
    const allIds = [...new Set([...noteIds, ...nested])];
    setStatus("删除中…");
    try {
      await Promise.all(allIds.map(api.deleteNote));
      setNotes((current) => current.filter((note) => !allIds.includes(note.id)));
      patchMetadata((current) => ({
        ...current,
        trash: {
          noteIds: current.trash.noteIds.filter((id) => !allIds.includes(id)),
          folders: current.trash.folders
            .filter((folder) => !folderSet.has(folder.id))
            .map((folder) => ({ ...folder, noteIds: folder.noteIds.filter((id) => !allIds.includes(id)) })),
        },
      }));
      setStatus("已删除");
    } catch {
      setStatus("删除失败");
    }
  }

  async function deleteItems(noteIds: string[], folderIds: string[]) {
    if (inTrash) await permanentlyDelete(noteIds, folderIds);
    else softDelete(noteIds, folderIds);
    setSelected(new Set());
    setSelecting(false);
    if (noteIds.includes(activeId ?? "")) setActiveId(null);
  }

  function restoreSelected() {
    if (!metadata) return;
    const noteIds = [...selected].filter((key) => key.startsWith("n:")).map((key) => key.slice(2));
    const folderIds = [...selected].filter((key) => key.startsWith("f:")).map((key) => key.slice(2));
    patchMetadata((current) => ({
      ...current,
      folders: [
        ...current.folders,
        ...current.trash.folders.filter((folder) => folderIds.includes(folder.id)),
      ],
      trash: {
        noteIds: current.trash.noteIds.filter((id) => !noteIds.includes(id)),
        folders: current.trash.folders.filter((folder) => !folderIds.includes(folder.id)),
      },
    }));
    setSelected(new Set());
    setSelecting(false);
  }

  function moveSelected(targetId: string) {
    const noteIds = [...selected].filter((key) => key.startsWith("n:")).map((key) => key.slice(2));
    patchMetadata((current) => ({
      ...current,
      folders: moveNotesToFolder(current.folders, targetId, noteIds),
    }));
    setSelected(new Set());
    setSelecting(false);
    setMoveOpen(false);
    openFolder(targetId);
  }

  async function logout() {
    await api.logout().catch(() => undefined);
    setUser(null);
    setNotes([]);
    setMetadata(null);
    setMenuOpen(false);
    setSettingAvatar(false);
    setAvatarSetupRequired(false);
    setNamingNotebook(false);
    setNotebookNameRequired(false);
  }

  function handleAuthenticated(authenticatedUser: User, isNewUser: boolean) {
    setUser(authenticatedUser);
    setNotebookNameRequired(isNewUser);
    setAvatarSetupRequired(isNewUser);
    setSettingAvatar(isNewUser);
    setNamingNotebook(false);
  }

  function finishAvatarSetup() {
    setSettingAvatar(false);
    if (avatarSetupRequired) {
      setAvatarSetupRequired(false);
      setNamingNotebook(true);
    }
  }

  function saveNotebookName(name: string) {
    patchMetadata((current) => ({ ...current, notebookName: name }));
    setNamingNotebook(false);
    setNotebookNameRequired(false);
  }

  if (checkingAuth) return <div className="splash"><div className="auth-mark">H</div><span>正在打开 HNote…</span></div>;
  if (!user) return <AuthScreen onAuthenticated={handleAuthenticated} />;
  if (settingAvatar) {
    return (
      <AvatarSetupScreen
        user={user}
        required={avatarSetupRequired}
        onSaved={setUser}
        onContinue={finishAvatarSetup}
        onCancel={avatarSetupRequired ? undefined : () => setSettingAvatar(false)}
      />
    );
  }
  if (!metadata) return <div className="splash"><div className="auth-mark">H</div><span>正在读取笔记…</span></div>;
  if (namingNotebook) {
    return (
      <NotebookNameScreen
        initialName={notebookNameRequired ? "" : metadata.notebookName}
        required={notebookNameRequired}
        onSave={saveNotebookName}
        onCancel={() => setNamingNotebook(false)}
      />
    );
  }

  const selectedNoteIds = [...selected].filter((key) => key.startsWith("n:")).map((key) => key.slice(2));
  const selectedFolderIds = [...selected].filter((key) => key.startsWith("f:")).map((key) => key.slice(2));
  const visibleKeys = [
    ...visibleFolders.map((folder) => `f:${folder.id}`),
    ...visibleNotes.map((note) => `n:${note.id}`),
  ];
  const allSelected = visibleKeys.length > 0 && visibleKeys.every((key) => selected.has(key));

  return (
    <main className={`notes-app screen-${screen}`}>
      <aside className="sidebar">
        <header className="app-header">
          <div>
            <p className="eyebrow">HNOTE</p>
            <h1>{metadata.notebookName}</h1>
          </div>
          <div className="account">
            <button className="avatar" aria-label="打开用户菜单" onClick={() => setMenuOpen(!menuOpen)}>
              <AvatarImage user={user} className="avatar-image" />
            </button>
            {menuOpen && (
              <div className="account-menu">
                <strong>{user.username}</strong>
                <button onClick={() => {
                  setAvatarSetupRequired(false);
                  setSettingAvatar(true);
                  setMenuOpen(false);
                }}>设置头像</button>
                <button onClick={() => { setRenameOpen(true); setMenuOpen(false); }}>修改用户名</button>
                <button onClick={() => { setNamingNotebook(true); setMenuOpen(false); }}>修改笔记本名称</button>
                <button onClick={() => setTheme(theme === "light" ? "dark" : "light")}>
                  {theme === "light" ? "切换深色模式" : "切换浅色模式"}
                </button>
                <button className="danger-text" onClick={logout}>退出登录</button>
              </div>
            )}
          </div>
        </header>

        <div className="search-wrap">
          <span>⌕</span>
          <input aria-label="搜索笔记" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索标题或内容" />
        </div>

        <div className="toolbar">
          <button className={selecting ? "active" : ""} onClick={() => {
            setSelecting(!selecting);
            if (selecting) setSelected(new Set());
          }}>多选</button>
          <button disabled={!visibleKeys.length} onClick={() => setSelected(
            allSelected ? new Set() : new Set(visibleKeys),
          )}>{allSelected ? "取消全选" : "全选"}</button>
          <button disabled={inTrash} onClick={createNewFolder}>新建文件夹</button>
          <button className="new-note" onClick={addNote} aria-label="新建笔记" />
        </div>

        {selected.size > 0 && (
          <div className="selection-bar">
            <span>已选 {selected.size} 项</span>
            {inTrash ? <button onClick={restoreSelected}>恢复</button> : selectedNoteIds.length > 0 && (
              <button onClick={() => setMoveOpen(true)}>移动</button>
            )}
            <button className="danger-text" onClick={() => deleteItems(selectedNoteIds, selectedFolderIds)}>
              {inTrash ? "永久删除" : "删除"}
            </button>
          </div>
        )}

        <nav className="note-list" aria-label="笔记列表">
          <div className="note-list-content">
            {folderId && (
              <div className="folder-path">
                <button onClick={() => openFolder(inTrash && folderId !== TRASH_ID ? TRASH_ID : null)}>← 返回</button>
                <strong>{currentFolder?.name ?? "最近删除"}</strong>
                {currentFolder && !inTrash && <button onClick={() => renameFolder(currentFolder)}>重命名</button>}
              </div>
            )}
            {!visibleFolders.length && !visibleNotes.length && <div className="empty">这里还没有内容</div>}
            {visibleFolders.map((folder) => {
              const key = `f:${folder.id}`;
              const pinned = metadata.pinned.folderIds.includes(folder.id);
              return (
                <div className="list-row" key={folder.id}>
                  {selecting && <input type="checkbox" checked={selected.has(key)} onChange={() => toggleSelection(key)} />}
                  <button className="folder-card" onClick={() => selecting ? toggleSelection(key) : openFolder(folder.id)}>
                    <span className="folder-icon">⌑</span>
                    <span><strong>{folder.name}</strong><small>{folder.noteIds.length} 篇笔记</small></span>
                  </button>
                  {!inTrash && (
                    <button
                      className={`pin ${pinned ? "pinned" : ""}`}
                      onClick={() => togglePin("folder", folder.id)}
                      aria-pressed={pinned}
                      title={pinned ? "取消置顶" : "置顶"}
                    >
                      {pinned ? "取消置顶" : "置顶"}
                    </button>
                  )}
                </div>
              );
            })}
            {visibleNotes.map((note) => {
              const key = `n:${note.id}`;
              const pinned = metadata.pinned.noteIds.includes(note.id);
              return (
                <div className={`list-row ${note.id === activeId ? "active" : ""}`} key={note.id}>
                  {selecting && <input type="checkbox" checked={selected.has(key)} onChange={() => toggleSelection(key)} />}
                  <button className="note-card" onClick={() => {
                    if (selecting) toggleSelection(key);
                    else { setActiveId(note.id); setScreen("editor"); }
                  }}>
                    <strong>{normalizeTitle(note)}</strong>
                    <span>{preview(note)}</span>
                    <small>{new Date(note.updatedAt).toLocaleDateString("zh-CN", { month: "short", day: "numeric" })}</small>
                  </button>
                  {!inTrash && (
                    <button
                      className={`pin ${pinned ? "pinned" : ""}`}
                      onClick={() => togglePin("note", note.id)}
                      aria-pressed={pinned}
                      title={pinned ? "取消置顶" : "置顶"}
                    >
                      {pinned ? "取消置顶" : "置顶"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {!folderId && (
            <button className="trash-link" onClick={() => openFolder(TRASH_ID)}>
              <span>♲</span><span>最近删除</span>
              <small>{metadata.trash.noteIds.length + metadata.trash.folders.length}</small>
            </button>
          )}
        </nav>
      </aside>

      <section className="editor">
        <header className="editor-header">
          <button className="mobile-back" onClick={() => setScreen("list")}>← 笔记</button>
          <span className={`save-status ${status.includes("失败") ? "failed" : ""}`}>{status}</span>
          <button
            className="delete-button"
            disabled={!activeNote}
            onClick={() => activeNote && deleteItems([activeNote.id], [])}
          >{inTrash ? "永久删除" : "删除"}</button>
        </header>
        <div className="editor-scroll" ref={editorScrollRef}>
          {error ? <div className="editor-empty"><h2>出了点小状况</h2><p>{error}</p></div> : activeNote ? (
            <article className="editor-paper">
              {inTrash && <div className="read-only-banner">最近删除中的笔记为只读，可先恢复后继续编辑。</div>}
              <input
                className="title-input"
                aria-label="笔记标题"
                value={activeNote.title}
                readOnly={inTrash}
                onChange={(event) => updateActive({ title: event.target.value })}
                placeholder="无标题笔记"
              />
              <textarea
                ref={contentInputRef}
                className="content-input"
                aria-label="笔记正文"
                value={activeNote.content}
                readOnly={inTrash}
                onChange={(event) => updateActive({ content: event.target.value })}
                placeholder="写点什么…"
              />
              <footer>{countWords(activeNote.content)} 字</footer>
            </article>
          ) : (
            <div className="editor-empty"><div className="empty-glyph">✎</div><h2>选择一篇笔记</h2><p>或新建一篇，开始记录此刻。</p></div>
          )}
        </div>
      </section>

      {moveOpen && (
        <div className="modal-backdrop" onMouseDown={() => setMoveOpen(false)}>
          <section className="modal" onMouseDown={(event) => event.stopPropagation()}>
            <h2>移动到文件夹</h2>
            {metadata.folders.map((folder) => <button className="modal-option" key={folder.id} onClick={() => moveSelected(folder.id)}>{folder.name}</button>)}
            {!metadata.folders.length && <p>请先新建一个文件夹。</p>}
            <button className="secondary wide" onClick={() => setMoveOpen(false)}>取消</button>
          </section>
        </div>
      )}

      {renameOpen && <RenameDialog user={user} onClose={() => setRenameOpen(false)} onRenamed={setUser} />}
    </main>
  );
}

function RenameDialog({ user, onClose, onRenamed }: {
  user: User;
  onClose: () => void;
  onRenamed: (user: User) => void;
}) {
  const [name, setName] = useState(user.username);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const result = await api.rename(name.trim());
      onRenamed(result.user);
      onClose();
    } catch (caught) {
      setError(caught instanceof ApiError && caught.status === 409 ? "用户名已被占用" : "保存失败，请稍后重试");
    }
  }
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form className="modal" onSubmit={submit} onMouseDown={(event) => event.stopPropagation()}>
        <h2>修改用户名</h2>
        <input value={name} minLength={3} required onChange={(event) => setName(event.target.value)} autoFocus />
        <div className="form-error">{error}</div>
        <div className="modal-actions"><button type="button" className="secondary" onClick={onClose}>取消</button><button className="primary">保存</button></div>
      </form>
    </div>
  );
}

export default App;
