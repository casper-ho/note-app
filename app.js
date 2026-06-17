(function () {
  const STORAGE_KEY = "plain-notes:v1";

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

  function createInitialNote() {
    return createNote({ title: "新笔记", content: "开始记录你的想法。" });
  }

  function getNextDefaultTitle(notes) {
    const defaultIndexes = notes
      .map((note) => {
        const title = note.title.trim();
        if (title === "新笔记") return 0;
        const match = title.match(/^新笔记(\d+)$/);
        return match ? Number(match[1]) : null;
      })
      .filter((index) => Number.isInteger(index));

    if (defaultIndexes.length === 0) return "新笔记";
    return `新笔记${Math.max(...defaultIndexes) + 1}`;
  }

  function normalizeTitle(note) {
    return note.title.trim() || "无标题笔记";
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
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveNotes(storage, notes) {
    storage.setItem(STORAGE_KEY, JSON.stringify(notes));
  }

  function NotesApp(documentRef, storage) {
    const elements = {
      list: documentRef.getElementById("noteList"),
      newButton: documentRef.getElementById("newNoteButton"),
      deleteButton: documentRef.getElementById("deleteNoteButton"),
      multiSelectButton: documentRef.getElementById("multiSelectButton"),
      selectAllButton: documentRef.getElementById("selectAllButton"),
      selectionCount: documentRef.getElementById("selectionCount"),
      search: documentRef.getElementById("searchInput"),
      title: documentRef.getElementById("titleInput"),
      content: documentRef.getElementById("contentInput"),
      status: documentRef.getElementById("saveStatus"),
      wordCount: documentRef.getElementById("wordCount"),
    };

    let notes = loadNotes(storage);
    let activeId = notes[0]?.id || null;
    let selectionMode = false;
    let selectedIds = new Set();

    function persist() {
      saveNotes(storage, notes);
      elements.status.textContent = "已保存";
    }

    function getActiveNote() {
      return notes.find((note) => note.id === activeId) || null;
    }

    function getVisibleNotes() {
      return filterNotes(notes, elements.search.value);
    }

    function pruneSelection() {
      const noteIds = new Set(notes.map((note) => note.id));
      selectedIds = new Set([...selectedIds].filter((id) => noteIds.has(id)));
    }

    function ensureNote() {
      if (notes.length > 0) return;
      const note = createInitialNote();
      notes = [note];
      activeId = note.id;
      persist();
    }

    function renderSelectionControls() {
      const visibleIds = getVisibleNotes().map((note) => note.id);
      const selectedIdList = [...selectedIds];
      const selectedVisibleCount = visibleIds.filter((id) => selectedIds.has(id)).length;
      const allVisibleSelected = areAllSelected(visibleIds, selectedIdList);

      elements.multiSelectButton.textContent = getMultiSelectLabel();
      elements.multiSelectButton.classList.toggle("active", selectionMode);
      elements.selectAllButton.disabled = visibleIds.length === 0;
      elements.selectAllButton.textContent = allVisibleSelected ? "取消全选" : "全选";
      elements.selectionCount.textContent = selectionMode
        ? `已选 ${selectedIds.size} 项`
        : "已选 0 项";
      elements.selectionCount.title = selectionMode
        ? `当前列表已选 ${selectedVisibleCount} 项`
        : "";
    }

    function renderList() {
      const visibleNotes = getVisibleNotes();
      elements.list.innerHTML = "";

      if (visibleNotes.length === 0) {
        const empty = documentRef.createElement("li");
        empty.className = "empty-list";
        empty.textContent = "没有匹配的笔记";
        elements.list.appendChild(empty);
        renderSelectionControls();
        return;
      }

      visibleNotes.forEach((note) => {
        const item = documentRef.createElement("li");
        const row = documentRef.createElement("div");
        const checkbox = documentRef.createElement("input");
        const button = documentRef.createElement("button");
        const title = documentRef.createElement("span");
        const body = documentRef.createElement("span");
        const isSelected = selectedIds.has(note.id);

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
        title.className = "note-title";
        body.className = "note-preview";
        title.textContent = normalizeTitle(note);
        body.textContent = preview(note);

        button.append(title, body);
        row.append(checkbox, button);
        item.appendChild(row);
        elements.list.appendChild(item);
      });
      renderSelectionControls();
    }

    function renderEditor() {
      const active = getActiveNote();
      elements.title.value = active?.title || "";
      elements.content.value = active?.content || "";
      elements.deleteButton.textContent = selectionMode ? "删除所选" : "删除";
      elements.deleteButton.disabled = selectionMode ? selectedIds.size === 0 : !active;
      elements.wordCount.textContent = `${countWords(elements.content.value)} 字`;
    }

    function render() {
      ensureNote();
      pruneSelection();
      renderList();
      renderEditor();
    }

    function updateActive(changes) {
      const now = new Date().toISOString();
      notes = notes.map((note) => {
        if (note.id !== activeId) return note;
        return { ...note, ...changes, updatedAt: now };
      });
      elements.status.textContent = "保存中...";
      persist();
      renderList();
      renderEditor();
    }

    elements.newButton.addEventListener("click", () => {
      const note = createNote({ title: getNextDefaultTitle(notes) });
      notes = [note, ...notes];
      activeId = note.id;
      selectionMode = false;
      selectedIds.clear();
      persist();
      render();
      elements.title.focus();
      elements.title.select();
    });

    elements.deleteButton.addEventListener("click", () => {
      if (selectionMode) {
        const idsToDelete = [...selectedIds];
        if (idsToDelete.length === 0) return;
        notes = removeNotesByIds(notes, idsToDelete);
        selectedIds.clear();
        selectionMode = false;
        if (!notes.some((note) => note.id === activeId)) {
          activeId = sortNotes(notes)[0]?.id || null;
        }
        elements.search.value = "";
        persist();
        render();
        return;
      }

      const active = getActiveNote();
      if (!active) return;
      notes = notes.filter((note) => note.id !== active.id);
      activeId = sortNotes(notes)[0]?.id || null;
      elements.search.value = "";
      persist();
      render();
    });

    elements.list.addEventListener("click", (event) => {
      const checkbox = event.target.closest("[data-select-id]");
      if (checkbox) {
        const noteId = checkbox.dataset.selectId;
        if (checkbox.checked) {
          selectedIds.add(noteId);
        } else {
          selectedIds.delete(noteId);
        }
        render();
        return;
      }

      const button = event.target.closest("[data-note-id]");
      if (!button) return;
      if (selectionMode) {
        const noteId = button.dataset.noteId;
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

    elements.multiSelectButton.addEventListener("click", () => {
      selectionMode = !selectionMode;
      if (!selectionMode) {
        selectedIds.clear();
      }
      render();
    });

    elements.selectAllButton.addEventListener("click", () => {
      const visibleIds = getVisibleNotes().map((note) => note.id);
      selectedIds = new Set(toggleAllSelection(visibleIds, [...selectedIds]));
      selectionMode = selectedIds.size > 0;
      render();
    });

    elements.search.addEventListener("input", render);
    elements.title.addEventListener("input", () => updateActive({ title: elements.title.value }));
    elements.content.addEventListener("input", () => updateActive({ content: elements.content.value }));

    render();

    return {
      get notes() {
        return notes;
      },
      get activeId() {
        return activeId;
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
    areAllSelected,
    countWords,
    createInitialNote,
    createNote,
    filterNotes,
    getNextDefaultTitle,
    getMultiSelectLabel,
    loadNotes,
    normalizeTitle,
    preview,
    removeNotesByIds,
    saveNotes,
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
