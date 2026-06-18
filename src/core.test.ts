import { describe, expect, it, vi } from "vitest";
import {
  countWords,
  createFolder,
  filterNotes,
  formatSavedStatus,
  getLooseNotes,
  getNextSequentialName,
  loadMetadata,
  moveNotesToFolder,
  normalizeTheme,
  normalizeTitle,
  preview,
  sortWithPinned,
  togglePinnedId,
} from "./core";
import type { Note } from "./types";

vi.stubGlobal("crypto", { randomUUID: () => "generated-id" });

const note = (id: string, title: string, content = "", updatedAt = "2026-01-01T00:00:00.000Z"): Note => ({
  id,
  title,
  content,
  createdAt: updatedAt,
  updatedAt,
});

describe("笔记核心逻辑", () => {
  it("处理空标题、正文预览和中英文计数", () => {
    expect(normalizeTitle(note("1", "   "))).toBe("无标题笔记");
    expect(preview(note("1", "", " 第一行\n\n第二行 "))).toBe("第一行 第二行");
    expect(countWords("今天 write notes")).toBe(4);
  });

  it("为保存状态附加具体时间", () => {
    expect(formatSavedStatus(new Date(2026, 5, 18, 14, 5, 9))).toContain("14:05:09");
    expect(formatSavedStatus("invalid")).toBe("已保存");
  });

  it("生成连续且不冲突的默认名称", () => {
    expect(getNextSequentialName([], "新笔记")).toBe("新笔记");
    expect(getNextSequentialName(["新笔记", "新笔记1", "会议"], "新笔记")).toBe("新笔记2");
  });

  it("搜索标题和正文并按更新时间排序", () => {
    const notes = [
      note("a", "购物", "牛奶", "2026-01-01T00:00:00.000Z"),
      note("b", "工作", "会议纪要", "2026-01-02T00:00:00.000Z"),
    ];
    expect(filterNotes(notes, "会议").map((item) => item.id)).toEqual(["b"]);
    expect(filterNotes(notes, "").map((item) => item.id)).toEqual(["b", "a"]);
  });

  it("让置顶项目排在普通项目之前", () => {
    const notes = [
      note("new", "新", "", "2026-01-02T00:00:00.000Z"),
      note("pinned", "置顶", "", "2026-01-01T00:00:00.000Z"),
    ];
    expect(sortWithPinned(notes, ["pinned"])[0].id).toBe("pinned");
  });

  it("可以置顶并取消置顶笔记或文件夹", () => {
    expect(togglePinnedId([], "item")).toEqual(["item"]);
    expect(togglePinnedId(["other", "item"], "item")).toEqual(["other"]);
  });

  it("识别未归档笔记并在文件夹间移动", () => {
    const folders = [
      { ...createFolder("来源", ["a"]), id: "source" },
      { ...createFolder("目标", ["c"]), id: "target" },
    ];
    expect(getLooseNotes([note("a", "A"), note("b", "B")], folders).map((item) => item.id)).toEqual(["b"]);
    const moved = moveNotesToFolder(folders, "target", ["a", "b"]);
    expect(moved.find((folder) => folder.id === "source")?.noteIds).toEqual([]);
    expect(moved.find((folder) => folder.id === "target")?.noteIds).toEqual(["a", "b", "c"]);
  });

  it("在损坏的本地数据和未知主题下安全回退", () => {
    const storage = { getItem: () => "{bad json" } as unknown as Storage;
    expect(loadMetadata(storage, "user")).toEqual({
      notebookName: "我的笔记",
      folders: [],
      trash: { noteIds: [], folders: [] },
      pinned: { noteIds: [], folderIds: [] },
    });
    expect(normalizeTheme("unknown")).toBe("light");
  });

  it("按用户保存并读取自定义笔记本名称", () => {
    const storage = {
      getItem: () => JSON.stringify({
        notebookName: "旅行手记",
        folders: [],
        trash: { noteIds: [], folders: [] },
        pinned: { noteIds: [], folderIds: [] },
      }),
    } as unknown as Storage;
    expect(loadMetadata(storage, "user").notebookName).toBe("旅行手记");
  });
});
