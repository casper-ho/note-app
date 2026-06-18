(function () {
  const STORAGE_KEY = "plain-notes:v1";
  const THEME_KEY = "plain-notes-theme:v1";
  const NOTES_API = "/api/notes";
  const TRASH_FOLDER_ID = "__recently_deleted__";
  const TRASH_FOLDER_NAME = "最近删除";
  const NOTE_SELECTION_PREFIX = "note:";
  const FOLDER_SELECTION_PREFIX = "folder:";

  function noteSelectionKey(id) {
    return `${NOTE_SELECTION_PREFIX}${id}`;
  }

  function folderSelectionKey(id) {
    return `${FOLDER_SELECTION_PREFIX}${id}`;
  }

  function selectionKeyId(key) {
    return key.includes(":") ? key.slice(key.indexOf(":") + 1) : key;
  }

  function selectedNoteIds(selectedKeys) {
    return selectedKeys
      .filter((key) => key.startsWith(NOTE_SELECTION_PREFIX))
      .map(selectionKeyId);
  }

  function selectedFolderIds(selectedKeys) {
    return selectedKeys
      .filter((key) => key.startsWith(FOLDER_SELECTION_PREFIX))
      .map(selectionKeyId);
  }

  function createNote(overrides) {
    const now = new Date().toISOString();
    return {
      id: crypto.randomUUID(),
      title: "",
      content: "",
      createdAt: now,
      updatedAt: now,
      ...overrides,
    };
  }

  function createFolder(name, noteIds) {
    const now = new Date().toISOString();
    return {
      id: crypto.randomUUID(),
      name: normalizeFolderName(name),
      noteIds: [...new Set(noteIds)],
      createdAt: now,
      updatedAt: now,
    };
  }

  function createInitialNote() {
    return createNote({ title: "新笔记", content: "开始记录你的想法。" });
  }

  function getNextDefaultTitle(notes) {
    return getNextSequentialName(notes.map((note) => note.title), "新笔记");
  }

  function getNextDefaultFolderName(folders) {
    return getNextSequentialName(folders.map((folder) => folder.name), "新文件夹");
  }

  function getNextSequentialName(names, baseName) {
    const escapedBaseName = baseName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`^${escapedBaseName}(\\d+)$`);
    const defaultIndexes = names
      .map((name) => {
        const value = String(name || "").trim();
        if (value === baseName) return 0;
        const match = value.match(pattern);
        return match ? Number(match[1]) : null;
      })
      .filter((index) => Number.isInteger(index));

    if (defaultIndexes.length === 0) return baseName;
    return `${baseName}${Math.max(...defaultIndexes) + 1}`;
  }

  function normalizeTitle(note) {
    return note.title.trim() || "无标题笔记";
  }

  function normalizeFolderName(name) {
    return name.trim() || "新文件夹";
  }

  function preview(note) {
    const text = note.content.replace(/\s+/g, " ").trim();
    return text || "暂无内容";
  }

  function sortNotes(notes) {
    return [...notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  function filterNotes(notes, query) {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return sortNotes(notes);
    return sortNotes(notes).filter((note) => {
      return `${note.title} ${note.content}`.toLowerCase().includes(keyword);
    });
  }

  function areAllSelected(noteIds, selectedIds) {
    return noteIds.length > 0 && noteIds.every((id) => selectedIds.includes(id));
  }

  function toggleAllSelection(noteIds, selectedIds) {
    const selected = new Set(selectedIds);
    if (areAllSelected(noteIds, selectedIds)) {
      noteIds.forEach((id) => selected.delete(id));
    } else {
      noteIds.forEach((id) => selected.add(id));
    }
    return [...selected];
  }

  function removeNotesByIds(notes, idsToRemove) {
    const removalSet = new Set(idsToRemove);
    return notes.filter((note) => !removalSet.has(note.id));
  }

  function removeNoteIdsFromFolders(folders, idsToRemove) {
    const removalSet = new Set(idsToRemove);
    return folders.map((folder) => ({
      ...folder,
      noteIds: folder.noteIds.filter((id) => !removalSet.has(id)),
    }));
  }

  function getFolderNoteIds(folders) {
    return new Set(folders.flatMap((folder) => folder.noteIds));
  }

  function getLooseNotes(notes, folders) {
    const folderNoteIds = getFolderNoteIds(folders);
    return notes.filter((note) => !folderNoteIds.has(note.id));
  }

  function createFolderFromNotes(folders, name, noteIds) {
    const folder = createFolder(name, noteIds);
    return [...removeNoteIdsFromFolders(folders, noteIds), folder];
  }

  function moveNotesToFolder(folders, targetFolderId, noteIds) {
    const uniqueNoteIds = [...new Set(noteIds)];
    const now = new Date().toISOString();
    return removeNoteIdsFromFolders(folders, uniqueNoteIds).map((folder) => {
      if (folder.id !== targetFolderId) return folder;
      return {
        ...folder,
        noteIds: [...uniqueNoteIds, ...folder.noteIds],
        updatedAt: now,
      };
    });
  }

  function removeFoldersByIds(folders, idsToRemove) {
    const removalSet = new Set(idsToRemove);
    return folders.filter((folder) => !removalSet.has(folder.id));
  }

  function getMultiSelectLabel() {
    return "多选";
  }

  function countWords(text) {
    const chineseChars = text.match(/[\u4e00-\u9fa5]/g) || [];
    const latinWords = text
      .replace(/[\u4e00-\u9fa5]/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    return chineseChars.length + latinWords.length;
  }

  function loadNotes(storage) {
    try {
      const parsed = JSON.parse(storage.getItem(STORAGE_KEY) || "[]");
      if (Array.isArray(parsed)) return parsed;
      return Array.isArray(parsed.notes) ? parsed.notes : [];
    } catch {
      return [];
    }
  }

  function saveNotes(storage, notes) {
    storage.setItem(STORAGE_KEY, JSON.stringify(notes));
  }

  function loadAppState(storage) {
    try {
      const parsed = JSON.parse(storage.getItem(STORAGE_KEY) || "[]");
      if (Array.isArray(parsed)) {
        return {
          notes: parsed,
          folders: [],
          trash: { noteIds: [], folders: [] },
          pinned: { noteIds: [], folderIds: [] },
        };
      }
      return {
        notes: Array.isArray(parsed.notes) ? parsed.notes : [],
        folders: Array.isArray(parsed.folders) ? parsed.folders : [],
        trash: {
          noteIds: Array.isArray(parsed.trash?.noteIds) ? parsed.trash.noteIds : [],
          folders: Array.isArray(parsed.trash?.folders) ? parsed.trash.folders : [],
        },
        pinned: {
          noteIds: Array.isArray(parsed.pinned?.noteIds) ? parsed.pinned.noteIds : [],
          folderIds: Array.isArray(parsed.pinned?.folderIds) ? parsed.pinned.folderIds : [],
        },
      };
    } catch {
      return {
        notes: [],
        folders: [],
        trash: { noteIds: [], folders: [] },
        pinned: { noteIds: [], folderIds: [] },
      };
    }
  }

  function saveAppState(storage, state) {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function normalizeTheme(theme) {
    return theme === "dark" ? "dark" : "light";
  }

  function loadTheme(storage) {
    try {
      return normalizeTheme(storage.getItem(THEME_KEY));
    } catch {
      return "light";
    }
  }

  function saveTheme(storage, theme) {
    storage.setItem(THEME_KEY, normalizeTheme(theme));
  }

  function applyTheme(documentRef, theme) {
    const nextTheme = normalizeTheme(theme);
    documentRef.body.dataset.theme = nextTheme;
    return nextTheme;
  }

  async function requestJson(url, options) {
    const response = await fetch(url, {
      headers: { "Content-Type": "application/json" },
      ...options,
    });
    if (response.status === 401) {
      window.location.href = "login.html";
      throw new Error("Authentication required");
    }
    if (!response.ok) {
      throw new Error(`Request failed: ${response.status}`);
    }
    if (response.status === 204) return null;
    return response.json();
  }

  async function loadNotesFromApi() {
    const payload = await requestJson(NOTES_API);
    return Array.isArray(payload.notes) ? payload.notes : [];
  }

  async function loadCurrentUserFromApi() {
    const payload = await requestJson("/api/me");
    return payload.user || null;
  }

  async function createNoteInApi(note) {
    const payload = await requestJson(NOTES_API, {
      method: "POST",
      body: JSON.stringify(note),
    });
    return payload.note;
  }

  async function updateNoteInApi(note) {
    const payload = await requestJson(`${NOTES_API}/${encodeURIComponent(note.id)}`, {
      method: "PUT",
      body: JSON.stringify({
        title: note.title,
        content: note.content,
      }),
    });
    return payload.note;
  }

  async function deleteNoteFromApi(id) {
    await requestJson(`${NOTES_API}/${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  function NotesApp(documentRef, storage) {
    const elements = {
      list: documentRef.getElementById("noteList"),
      newButton: documentRef.getElementById("newNoteButton"),
      deleteButton: documentRef.getElementById("deleteNoteButton"),
      multiSelectButton: documentRef.getElementById("multiSelectButton"),
      selectAllButton: documentRef.getElementById("selectAllButton"),
      folderButton: documentRef.getElementById("folderButton"),
      deleteSelectedButton: documentRef.getElementById("deleteSelectedButton"),
      folderMenu: documentRef.getElementById("folderMenu"),
      selectionCount: documentRef.getElementById("selectionCount"),
      userMenuButton: documentRef.getElementById("userMenuButton"),
      userMenu: documentRef.getElementById("userMenu"),
      renameUserButton: documentRef.getElementById("renameUserButton"),
      usernameLabel: documentRef.getElementById("usernameLabel"),
      search: documentRef.getElementById("searchInput"),
      title: documentRef.getElementById("titleInput"),
      content: documentRef.getElementById("contentInput"),
      themeSelect: documentRef.getElementById("themeSelect"),
      logoutButton: documentRef.getElementById("logoutButton"),
      status: documentRef.getElementById("saveStatus"),
      wordCount: documentRef.getElementById("wordCount"),
    };

    const initialState = loadAppState(storage);
    let notes = initialState.notes;
    let folders = initialState.folders;
    let trash = initialState.trash;
    let pinned = initialState.pinned;
    let activeId = notes[0]?.id || null;
    let currentFolderId = null;
    let selectionMode = false;
    let selectedIds = new Set();
    let usingApi = false;
    let initialized = false;
    let currentUser = null;

    elements.themeSelect.value = applyTheme(documentRef, loadTheme(storage));

    async function initializeUser() {
      if (!elements.usernameLabel) return;
      try {
        currentUser = await loadCurrentUserFromApi();
        elements.usernameLabel.textContent = currentUser?.username || "用户";
      } catch {
        elements.usernameLabel.textContent = "用户";
      }
    }

    function hideUserMenu() {
      if (!elements.userMenu || !elements.userMenuButton) return;
      elements.userMenu.hidden = true;
      elements.userMenuButton.setAttribute("aria-expanded", "false");
    }

    function toggleUserMenu() {
      if (!elements.userMenu || !elements.userMenuButton) return;
      const nextOpen = elements.userMenu.hidden;
      elements.userMenu.hidden = !nextOpen;
      elements.userMenuButton.setAttribute("aria-expanded", String(nextOpen));
    }

    function persist() {
      saveAppState(storage, { notes: usingApi ? [] : notes, folders, trash, pinned });
      elements.status.textContent = "已保存";
    }

    async function initializeNotes() {
      try {
        let remoteNotes = await loadNotesFromApi();
        usingApi = true;

        if (remoteNotes.length === 0 && notes.length > 0) {
          remoteNotes = await Promise.all(notes.map((note) => createNoteInApi(note)));
        }

        if (remoteNotes.length === 0) {
          remoteNotes = [await createNoteInApi(createInitialNote())];
        }

        notes = remoteNotes;
        activeId = getVisibleNotes()[0]?.id || sortNotes(getAvailableNotes())[0]?.id || null;
        persist();
      } catch (error) {
        usingApi = false;
        if (notes.length === 0) {
          notes = [createInitialNote()];
          activeId = notes[0].id;
          persist();
        }
      }
      initialized = true;
      render();
    }

    function getActiveNote() {
      return notes.find((note) => note.id === activeId) || null;
    }

    function normalizeTrashState(nextTrash) {
      return {
        noteIds: [...new Set(nextTrash.noteIds || [])],
        folders: nextTrash.folders || [],
      };
    }

    function setTrash(nextTrash) {
      trash = normalizeTrashState(nextTrash);
    }

    function setPinned(nextPinned) {
      pinned = {
        noteIds: [...new Set(nextPinned.noteIds || [])],
        folderIds: [...new Set(nextPinned.folderIds || [])],
      };
    }

    function removePinnedItems(noteIdsToRemove, folderIdsToRemove) {
      setPinned({
        noteIds: pinned.noteIds.filter((id) => !noteIdsToRemove.includes(id)),
        folderIds: pinned.folderIds.filter((id) => !folderIdsToRemove.includes(id)),
      });
    }

    function sortWithPinned(items, pinnedIds) {
      const pinnedSet = new Set(pinnedIds);
      return [...items].sort((a, b) => {
        const pinDelta = Number(pinnedSet.has(b.id)) - Number(pinnedSet.has(a.id));
        if (pinDelta !== 0) return pinDelta;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
    }

    function togglePinnedNote(noteId) {
      const pinnedSet = new Set(pinned.noteIds);
      if (pinnedSet.has(noteId)) {
        pinnedSet.delete(noteId);
      } else {
        pinnedSet.add(noteId);
      }
      setPinned({ noteIds: [...pinnedSet], folderIds: pinned.folderIds });
      persist();
      render();
    }

    function togglePinnedFolder(folderId) {
      const pinnedSet = new Set(pinned.folderIds);
      if (pinnedSet.has(folderId)) {
        pinnedSet.delete(folderId);
      } else {
        pinnedSet.add(folderId);
      }
      setPinned({ noteIds: pinned.noteIds, folderIds: [...pinnedSet] });
      persist();
      render();
    }

    function getDeletedNoteIds() {
      return new Set([
        ...trash.noteIds,
        ...trash.folders.flatMap((folder) => folder.noteIds),
      ]);
    }

    function getAvailableNotes() {
      const deletedNoteIds = getDeletedNoteIds();
      return notes.filter((note) => !deletedNoteIds.has(note.id));
    }

    function isTrashRoot() {
      return currentFolderId === TRASH_FOLDER_ID;
    }

    function isDeletedFolder(folderId) {
      return trash.folders.some((folder) => folder.id === folderId);
    }

    function isTrashContext() {
      return isTrashRoot() || isDeletedFolder(currentFolderId);
    }

    function getNotesForFolders(folderIds) {
      const folderIdSet = new Set(folderIds);
      return [...folders, ...trash.folders]
        .filter((folder) => folderIdSet.has(folder.id))
        .flatMap((folder) => folder.noteIds);
    }

    function softDeleteItems(noteIdsToDelete, folderIdsToDelete) {
      const now = new Date().toISOString();
      const folderIdSet = new Set(folderIdsToDelete);
      const foldersToTrash = folders
        .filter((folder) => folderIdSet.has(folder.id))
        .map((folder) => ({ ...folder, updatedAt: now }));
      const folderNoteIds = foldersToTrash.flatMap((folder) => folder.noteIds);
      const noteIds = noteIdsToDelete.filter((id) => !folderNoteIds.includes(id));

      setTrash({
        noteIds: [...trash.noteIds, ...noteIds],
        folders: [...trash.folders, ...foldersToTrash],
      });
      removePinnedItems([...noteIds, ...folderNoteIds], folderIdsToDelete);
      folders = removeFoldersByIds(removeNoteIdsFromFolders(folders, noteIds), folderIdsToDelete);
    }

    async function permanentlyDeleteItems(noteIdsToDelete, folderIdsToDelete) {
      const folderNoteIds = getNotesForFolders(folderIdsToDelete);
      const allNoteIdsToDelete = [...new Set([...noteIdsToDelete, ...folderNoteIds])];
      if (usingApi && allNoteIdsToDelete.length > 0) {
        try {
          await Promise.all(allNoteIdsToDelete.map((id) => deleteNoteFromApi(id)));
        } catch (error) {
          elements.status.textContent = "删除失败";
          return false;
        }
      }
      notes = removeNotesByIds(notes, allNoteIdsToDelete);
      folders = removeNoteIdsFromFolders(folders, allNoteIdsToDelete);
      setTrash({
        noteIds: trash.noteIds.filter((id) => !allNoteIdsToDelete.includes(id)),
        folders: removeFoldersByIds(removeNoteIdsFromFolders(trash.folders, allNoteIdsToDelete), folderIdsToDelete),
      });
      removePinnedItems(allNoteIdsToDelete, folderIdsToDelete);
      return true;
    }

    function getVisibleNotes() {
      const currentFolder = getCurrentFolderFromAnyList();
      let baseNotes;
      if (isTrashRoot()) {
        const deletedNoteIds = new Set(trash.noteIds);
        baseNotes = notes.filter((note) => deletedNoteIds.has(note.id));
      } else if (currentFolder) {
        baseNotes = notes.filter((note) => currentFolder.noteIds.includes(note.id));
      } else {
        baseNotes = getLooseNotes(getAvailableNotes(), folders);
      }
      const visibleNotes = filterNotes(baseNotes, elements.search.value);
      return isTrashContext() ? visibleNotes : sortWithPinned(visibleNotes, pinned.noteIds);
    }

    function getVisibleFolders() {
      if (isTrashRoot()) {
        const keyword = elements.search.value.trim().toLowerCase();
        const sortedTrashFolders = [...trash.folders].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        if (!keyword) return sortedTrashFolders;
        return sortedTrashFolders.filter((folder) => folder.name.toLowerCase().includes(keyword));
      }
      if (currentFolderId) return [];
      const keyword = elements.search.value.trim().toLowerCase();
      const sortedFolders = sortWithPinned(folders, pinned.folderIds);
      if (!keyword) return sortedFolders;
      return sortedFolders.filter((folder) => folder.name.toLowerCase().includes(keyword));
    }

    function getCurrentFolder() {
      if (isTrashRoot()) return null;
      return folders.find((folder) => folder.id === currentFolderId) || null;
    }

    function getCurrentFolderFromAnyList() {
      if (isTrashRoot()) return null;
      return folders.find((folder) => folder.id === currentFolderId)
        || trash.folders.find((folder) => folder.id === currentFolderId)
        || null;
    }

    function pruneSelection() {
      const noteIds = new Set(notes.map((note) => note.id));
      const folderIds = new Set([...folders, ...trash.folders].map((folder) => folder.id));
      selectedIds = new Set([...selectedIds].filter((key) => {
        if (key.startsWith(NOTE_SELECTION_PREFIX)) return noteIds.has(selectionKeyId(key));
        if (key.startsWith(FOLDER_SELECTION_PREFIX)) return folderIds.has(selectionKeyId(key));
        return noteIds.has(key);
      }));
    }

    function syncActiveNoteToCurrentView() {
      const visibleNotes = getVisibleNotes();
      if (visibleNotes.some((note) => note.id === activeId)) return;
      activeId = visibleNotes[0]?.id || null;
    }

    function getSelectedNoteIds() {
      return selectedNoteIds([...selectedIds]);
    }

    function hideFolderMenu() {
      elements.folderMenu.hidden = true;
      elements.folderMenu.innerHTML = "";
    }

    function positionFolderMenu(x, y) {
      elements.folderMenu.hidden = false;
      const width = elements.folderMenu.offsetWidth || 260;
      const height = elements.folderMenu.offsetHeight || 220;
      const viewportWidth = window.innerWidth || 1024;
      const viewportHeight = window.innerHeight || 768;
      const maxLeft = Math.max(12, viewportWidth - width - 12);
      const maxTop = Math.max(12, viewportHeight - height - 12);
      elements.folderMenu.style.left = `${Math.min(Math.max(12, x), maxLeft)}px`;
      elements.folderMenu.style.top = `${Math.min(Math.max(12, y), maxTop)}px`;
    }

    function openFolderMenu(x, y) {
      const noteIds = getSelectedNoteIds();
      if (noteIds.length === 0) return;
      elements.folderMenu.innerHTML = "";

      const title = documentRef.createElement("div");
      title.className = "folder-menu-title";
      title.textContent = "存入文件夹";
      elements.folderMenu.appendChild(title);

      folders.forEach((folder) => {
        const item = documentRef.createElement("button");
        item.type = "button";
        item.className = "folder-menu-item";
        item.dataset.menuFolderId = folder.id;
        item.textContent = folder.name;
        elements.folderMenu.appendChild(item);
      });

      const newFolderItem = documentRef.createElement("button");
      newFolderItem.type = "button";
      newFolderItem.className = "folder-menu-item folder-menu-new";
      newFolderItem.dataset.menuNewFolder = "true";
      newFolderItem.textContent = "新建文件夹";
      elements.folderMenu.appendChild(newFolderItem);
      positionFolderMenu(x, y);
    }

    function moveSelectedNotesToFolder(folderId) {
      const noteIds = getSelectedNoteIds();
      if (noteIds.length === 0) return;
      folders = moveNotesToFolder(folders, folderId, noteIds);
      currentFolderId = folderId;
      activeId = noteIds[0] || null;
      selectedIds.clear();
      selectionMode = false;
      elements.search.value = "";
      hideFolderMenu();
      persist();
      render();
    }

    function moveSelectedNotesToNewFolder() {
      const noteIds = getSelectedNoteIds();
      if (noteIds.length === 0) return;
      const folder = createFolder(getNextDefaultFolderName(folders), noteIds);
      folders = [...removeNoteIdsFromFolders(folders, noteIds), folder];
      currentFolderId = folder.id;
      activeId = noteIds[0] || null;
      selectedIds.clear();
      selectionMode = false;
      elements.search.value = "";
      hideFolderMenu();
      persist();
      render();
    }

    function ensureNote() {
      if (!initialized) return;
      if (notes.length > 0) return;
      if (usingApi) return;
      const note = createInitialNote();
      notes = [note];
      activeId = note.id;
      persist();
    }

    function renderSelectionControls() {
      const visibleIds = [
        ...getVisibleFolders().map((folder) => folderSelectionKey(folder.id)),
        ...getVisibleNotes().map((note) => noteSelectionKey(note.id)),
      ];
      const selectedIdList = [...selectedIds];
      const selectedVisibleCount = visibleIds.filter((id) => selectedIds.has(id)).length;
      const allVisibleSelected = areAllSelected(visibleIds, selectedIdList);
      const selectedNotes = selectedNoteIds(selectedIdList);

      elements.multiSelectButton.textContent = getMultiSelectLabel();
      elements.multiSelectButton.classList.toggle("active", selectionMode);
      elements.selectAllButton.disabled = visibleIds.length === 0;
      elements.selectAllButton.textContent = allVisibleSelected ? "取消全选" : "全选";
      elements.folderButton.title = selectedNotes.length > 0 ? "存入文件夹" : "新建文件夹";
      elements.folderButton.setAttribute("aria-label", elements.folderButton.title);
      elements.folderButton.disabled = isTrashContext();
      elements.deleteSelectedButton.disabled = selectedIds.size === 0;
      elements.deleteSelectedButton.textContent = isTrashContext() ? "永久删除" : "删除所选";
      elements.selectionCount.hidden = selectedIds.size === 0;
      elements.selectionCount.textContent = `已选 ${selectedIds.size} 项`;
      elements.selectionCount.title = selectedIds.size > 0
        ? `当前列表已选 ${selectedVisibleCount} 项`
        : "";
    }

    function renderList() {
      const visibleFolders = getVisibleFolders();
      const visibleNotes = getVisibleNotes();
      elements.list.innerHTML = "";

      if (currentFolderId) {
        const backItem = documentRef.createElement("li");
        const backButton = documentRef.createElement("button");
        const folder = getCurrentFolderFromAnyList();
        const backLabel = documentRef.createElement("span");
        const renameButton = documentRef.createElement("button");
        backButton.type = "button";
        backButton.className = "folder-back";
        backButton.dataset.home = "true";
        const parentName = isDeletedFolder(currentFolderId) ? TRASH_FOLDER_NAME : "首页";
        backLabel.textContent = `← ${parentName} / ${folder ? folder.name : TRASH_FOLDER_NAME}`;
        renameButton.type = "button";
        renameButton.className = "folder-rename";
        renameButton.dataset.renameCurrentFolder = "true";
        renameButton.textContent = "重命名";
        renameButton.hidden = isTrashRoot() || isTrashContext();
        backButton.append(backLabel, renameButton);
        backItem.appendChild(backButton);
        elements.list.appendChild(backItem);
      }

      visibleFolders.forEach((folder) => {
        const item = documentRef.createElement("li");
        const row = documentRef.createElement("div");
        const checkbox = documentRef.createElement("input");
        const button = documentRef.createElement("button");
        const pinButton = documentRef.createElement("button");
        const title = documentRef.createElement("span");
        const meta = documentRef.createElement("span");
        const isSelected = selectedIds.has(folderSelectionKey(folder.id));
        const isPinned = pinned.folderIds.includes(folder.id);
        row.className = `note-row${selectionMode ? " selecting" : ""}`;
        checkbox.type = "checkbox";
        checkbox.className = "note-check";
        checkbox.dataset.selectFolderId = folder.id;
        checkbox.checked = isSelected;
        checkbox.hidden = !selectionMode;
        checkbox.setAttribute("aria-label", `选择文件夹${folder.name}`);
        button.type = "button";
        button.className = `folder-item${isSelected ? " selected" : ""}`;
        button.dataset.folderId = folder.id;
        pinButton.type = "button";
        pinButton.className = `pin-button${isPinned ? " active" : ""}`;
        pinButton.dataset.pinFolderId = folder.id;
        pinButton.textContent = isPinned ? "取消置顶" : "置顶";
        pinButton.hidden = isTrashContext();
        title.className = "folder-title";
        meta.className = "folder-meta";
        title.textContent = folder.name;
        meta.textContent = `${folder.noteIds.length} 篇笔记`;
        button.append(title, meta);
        row.append(checkbox, button, pinButton);
        item.appendChild(row);
        elements.list.appendChild(item);
      });

      if (visibleFolders.length === 0 && visibleNotes.length === 0) {
        const empty = documentRef.createElement("li");
        empty.className = "empty-list";
        empty.textContent = isTrashRoot()
          ? "最近删除中没有内容"
          : currentFolderId ? "这个文件夹还没有笔记" : "没有匹配的笔记";
        elements.list.appendChild(empty);
      }

      visibleNotes.forEach((note) => {
        const item = documentRef.createElement("li");
        const row = documentRef.createElement("div");
        const checkbox = documentRef.createElement("input");
        const button = documentRef.createElement("button");
        const pinButton = documentRef.createElement("button");
        const title = documentRef.createElement("span");
        const body = documentRef.createElement("span");
        const noteKey = noteSelectionKey(note.id);
        const isSelected = selectedIds.has(noteKey);
        const isPinned = pinned.noteIds.includes(note.id);

        row.className = `note-row${selectionMode ? " selecting" : ""}`;
        checkbox.type = "checkbox";
        checkbox.className = "note-check";
        checkbox.dataset.selectId = note.id;
        checkbox.checked = isSelected;
        checkbox.hidden = !selectionMode;
        checkbox.setAttribute("aria-label", `选择${normalizeTitle(note)}`);
        button.type = "button";
        button.className = [
          "note-item",
          note.id === activeId ? "active" : "",
          isSelected ? "selected" : "",
        ].filter(Boolean).join(" ");
        button.dataset.noteId = note.id;
        pinButton.type = "button";
        pinButton.className = `pin-button${isPinned ? " active" : ""}`;
        pinButton.dataset.pinNoteId = note.id;
        pinButton.textContent = isPinned ? "取消置顶" : "置顶";
        pinButton.hidden = isTrashContext();
        title.className = "note-title";
        body.className = "note-preview";
        title.textContent = normalizeTitle(note);
        body.textContent = preview(note);

        button.append(title, body);
        row.append(checkbox, button, pinButton);
        item.appendChild(row);
        elements.list.appendChild(item);
      });

      if (!currentFolderId) {
        const item = documentRef.createElement("li");
        const button = documentRef.createElement("button");
        const title = documentRef.createElement("span");
        const meta = documentRef.createElement("span");
        const trashCount = trash.noteIds.length + trash.folders.length;
        item.className = "trash-folder-row";
        button.type = "button";
        button.className = "folder-item trash-folder";
        button.dataset.trashFolder = "true";
        title.className = "folder-title";
        meta.className = "folder-meta";
        title.textContent = TRASH_FOLDER_NAME;
        meta.textContent = `${trashCount} 项`;
        button.append(title, meta);
        item.appendChild(button);
        elements.list.appendChild(item);
      }
      renderSelectionControls();
    }

    function renderEditor() {
      const active = getActiveNote();
      elements.title.value = active?.title || "";
      elements.content.value = active?.content || "";
      elements.deleteButton.textContent = isTrashContext() ? "永久删除" : "删除";
      elements.deleteButton.disabled = !active;
      elements.wordCount.textContent = `${countWords(elements.content.value)} 字`;
    }

    function render() {
      ensureNote();
      pruneSelection();
      syncActiveNoteToCurrentView();
      renderList();
      renderEditor();
    }

    async function updateActive(changes) {
      const now = new Date().toISOString();
      let updatedNote = null;
      notes = notes.map((note) => {
        if (note.id !== activeId) return note;
        updatedNote = { ...note, ...changes, updatedAt: now };
        return updatedNote;
      });
      elements.status.textContent = "保存中...";
      persist();
      renderList();
      renderEditor();
      if (usingApi && updatedNote) {
        try {
          const savedNote = await updateNoteInApi(updatedNote);
          notes = notes.map((note) => (note.id === savedNote.id ? savedNote : note));
          persist();
          renderList();
          renderEditor();
        } catch (error) {
          elements.status.textContent = "保存失败";
        }
      }
    }

    async function deleteSelectedItems() {
      const selectedKeys = [...selectedIds];
      const noteIdsToDelete = selectedNoteIds(selectedKeys);
      const folderIdsToDelete = selectedFolderIds(selectedKeys);
      if (noteIdsToDelete.length === 0 && folderIdsToDelete.length === 0) return;
      if (isTrashContext()) {
        const deleted = await permanentlyDeleteItems(noteIdsToDelete, folderIdsToDelete);
        if (!deleted) return;
      } else {
        softDeleteItems(noteIdsToDelete, folderIdsToDelete);
      }
      selectedIds.clear();
      selectionMode = false;
      if (folderIdsToDelete.includes(currentFolderId)) {
        currentFolderId = isTrashContext() ? TRASH_FOLDER_ID : null;
      }
      if (!notes.some((note) => note.id === activeId)) {
        activeId = getVisibleNotes()[0]?.id || sortNotes(getAvailableNotes())[0]?.id || null;
      }
      elements.search.value = "";
      persist();
      render();
    }

    elements.newButton.addEventListener("click", async () => {
      if (isTrashContext()) {
        currentFolderId = null;
      }
      let note = createNote({ title: getNextDefaultTitle(notes) });
      if (usingApi) {
        try {
          note = await createNoteInApi(note);
        } catch (error) {
          elements.status.textContent = "保存失败";
          return;
        }
      }
      notes = [note, ...notes];
      if (currentFolderId) {
        folders = folders.map((folder) => {
          if (folder.id !== currentFolderId) return folder;
          return { ...folder, noteIds: [note.id, ...folder.noteIds], updatedAt: note.updatedAt };
        });
      }
      activeId = note.id;
      selectionMode = false;
      selectedIds.clear();
      persist();
      render();
      elements.title.focus();
      elements.title.select();
    });

    elements.deleteButton.addEventListener("click", async () => {
      const active = getActiveNote();
      if (!active) return;
      if (isTrashContext()) {
        const deleted = await permanentlyDeleteItems([active.id], []);
        if (!deleted) return;
      } else {
        softDeleteItems([active.id], []);
      }
      activeId = getVisibleNotes()[0]?.id || sortNotes(getAvailableNotes())[0]?.id || null;
      elements.search.value = "";
      persist();
      render();
    });

    elements.deleteSelectedButton.addEventListener("click", deleteSelectedItems);

    elements.list.addEventListener("click", (event) => {
      const trashButton = event.target.closest("[data-trash-folder]");
      if (trashButton) {
        currentFolderId = TRASH_FOLDER_ID;
        selectedIds.clear();
        selectionMode = false;
        elements.search.value = "";
        activeId = getVisibleNotes()[0]?.id || null;
        render();
        return;
      }

      const currentFolderRenameButton = event.target.closest("[data-rename-current-folder]");
      if (currentFolderRenameButton) {
        const folder = getCurrentFolder();
        if (!folder) return;
        const nextName = window.prompt("请输入新的文件夹名称", folder.name);
        if (nextName === null) return;
        const now = new Date().toISOString();
        folders = folders.map((item) => (
          item.id === folder.id ? { ...item, name: normalizeFolderName(nextName), updatedAt: now } : item
        ));
        persist();
        render();
        return;
      }

      const homeButton = event.target.closest("[data-home]");
      if (homeButton) {
        currentFolderId = isDeletedFolder(currentFolderId) ? TRASH_FOLDER_ID : null;
        selectedIds.clear();
        selectionMode = false;
        elements.search.value = "";
        activeId = getVisibleNotes()[0]?.id || sortNotes(getAvailableNotes())[0]?.id || null;
        render();
        return;
      }

      const checkbox = event.target.closest("[data-select-id]");
      if (checkbox) {
        const noteId = noteSelectionKey(checkbox.dataset.selectId);
        if (checkbox.checked) {
          selectedIds.add(noteId);
        } else {
          selectedIds.delete(noteId);
        }
        render();
        return;
      }

      const folderCheckbox = event.target.closest("[data-select-folder-id]");
      if (folderCheckbox) {
        const folderId = folderSelectionKey(folderCheckbox.dataset.selectFolderId);
        if (folderCheckbox.checked) {
          selectedIds.add(folderId);
        } else {
          selectedIds.delete(folderId);
        }
        render();
        return;
      }

      const pinFolderButton = event.target.closest("[data-pin-folder-id]");
      if (pinFolderButton) {
        togglePinnedFolder(pinFolderButton.dataset.pinFolderId);
        return;
      }

      const pinNoteButton = event.target.closest("[data-pin-note-id]");
      if (pinNoteButton) {
        togglePinnedNote(pinNoteButton.dataset.pinNoteId);
        return;
      }

      const folderButton = event.target.closest("[data-folder-id]");
      if (folderButton) {
        const folderKey = folderSelectionKey(folderButton.dataset.folderId);
        if (selectionMode) {
          if (selectedIds.has(folderKey)) {
            selectedIds.delete(folderKey);
          } else {
            selectedIds.add(folderKey);
          }
          render();
          return;
        }
        currentFolderId = folderButton.dataset.folderId;
        selectedIds.clear();
        selectionMode = false;
        elements.search.value = "";
        activeId = getVisibleNotes()[0]?.id || null;
        render();
        return;
      }

      const button = event.target.closest("[data-note-id]");
      if (!button) return;
      if (selectionMode) {
        const noteId = noteSelectionKey(button.dataset.noteId);
        if (selectedIds.has(noteId)) {
          selectedIds.delete(noteId);
        } else {
          selectedIds.add(noteId);
        }
        render();
        return;
      }
      activeId = button.dataset.noteId;
      render();
    });

    elements.folderButton.addEventListener("click", () => {
      const selectedNoteIdList = getSelectedNoteIds();
      if (selectedNoteIdList.length > 0) {
        const rect = elements.folderButton.getBoundingClientRect();
        openFolderMenu(rect.left, rect.bottom + 6);
        return;
      }
      const folder = createFolder(getNextDefaultFolderName(folders), []);
      folders = [...folders, folder];
      selectedIds.clear();
      selectionMode = false;
      elements.search.value = "";
      persist();
      render();
    });

    elements.folderButton.addEventListener("contextmenu", (event) => {
      const selectedNoteIdList = getSelectedNoteIds();
      if (selectedNoteIdList.length === 0) return;
      event.preventDefault();
      openFolderMenu(event.clientX, event.clientY);
    });

    elements.list.addEventListener("contextmenu", (event) => {
      const selectedNoteIdList = getSelectedNoteIds();
      if (selectedNoteIdList.length === 0) return;
      if (!event.target.closest("[data-note-id]") && !event.target.closest("[data-select-id]")) return;
      event.preventDefault();
      openFolderMenu(event.clientX, event.clientY);
    });

    elements.folderMenu.addEventListener("click", (event) => {
      const folderItem = event.target.closest("[data-menu-folder-id]");
      if (folderItem) {
        moveSelectedNotesToFolder(folderItem.dataset.menuFolderId);
        return;
      }

      const newFolderItem = event.target.closest("[data-menu-new-folder]");
      if (newFolderItem) {
        moveSelectedNotesToNewFolder();
      }
    });

    elements.multiSelectButton.addEventListener("click", () => {
      selectionMode = !selectionMode;
      if (!selectionMode) {
        selectedIds.clear();
      }
      render();
    });

    elements.selectAllButton.addEventListener("click", () => {
      const visibleIds = [
        ...getVisibleFolders().map((folder) => folderSelectionKey(folder.id)),
        ...getVisibleNotes().map((note) => noteSelectionKey(note.id)),
      ];
      selectedIds = new Set(toggleAllSelection(visibleIds, [...selectedIds]));
      selectionMode = selectedIds.size > 0;
      render();
    });

    elements.search.addEventListener("input", render);
    elements.title.addEventListener("input", () => updateActive({ title: elements.title.value }));
    elements.content.addEventListener("input", () => updateActive({ content: elements.content.value }));
    elements.userMenuButton.addEventListener("click", (event) => {
      event.stopPropagation();
      hideFolderMenu();
      toggleUserMenu();
    });
    elements.renameUserButton.addEventListener("click", async () => {
      window.location.href = "profile.html";
    });
    elements.themeSelect.addEventListener("change", () => {
      const nextTheme = applyTheme(documentRef, elements.themeSelect.value);
      saveTheme(storage, nextTheme);
      hideUserMenu();
    });
    elements.logoutButton.addEventListener("click", async () => {
      try {
        await fetch("/api/logout", { method: "POST" });
      } finally {
        window.location.href = "login.html";
      }
    });
    documentRef.addEventListener("click", (event) => {
      if (event.target === elements.folderButton || elements.folderButton.contains(event.target)) return;
      if (event.target === elements.folderMenu || elements.folderMenu.contains(event.target)) return;
      if (event.target === elements.userMenuButton || elements.userMenuButton.contains(event.target)) return;
      if (event.target === elements.userMenu || elements.userMenu.contains(event.target)) return;
      hideFolderMenu();
      hideUserMenu();
    });

    render();
    initializeUser();
    initializeNotes();

    return {
      get notes() {
        return notes;
      },
      get folders() {
        return folders;
      },
      get trash() {
        return trash;
      },
      get pinned() {
        return pinned;
      },
      get activeId() {
        return activeId;
      },
      get currentFolderId() {
        return currentFolderId;
      },
      get selectedIds() {
        return [...selectedIds];
      },
      get selectionMode() {
        return selectionMode;
      },
    };
  }

  window.NoteCore = {
    STORAGE_KEY,
    THEME_KEY,
    applyTheme,
    areAllSelected,
    countWords,
    createFolder,
    createFolderFromNotes,
    createInitialNote,
    createNote,
    filterNotes,
    folderSelectionKey,
    getLooseNotes,
    getNextDefaultFolderName,
    getNextDefaultTitle,
    getNextSequentialName,
    getMultiSelectLabel,
    loadAppState,
    loadNotes,
    loadTheme,
    normalizeTitle,
    normalizeFolderName,
    normalizeTheme,
    noteSelectionKey,
    preview,
    moveNotesToFolder,
    removeFoldersByIds,
    removeNoteIdsFromFolders,
    removeNotesByIds,
    saveAppState,
    saveNotes,
    saveTheme,
    selectedFolderIds,
    selectedNoteIds,
    selectionKeyId,
    sortNotes,
    toggleAllSelection,
  };
  window.NotesApp = NotesApp;

  function boot() {
    if (document.getElementById("noteList")) {
      NotesApp(document, localStorage);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
