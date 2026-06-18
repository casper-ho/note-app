import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

describe("账号入口", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("未登录时可以切换到注册表单并提交", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "Authentication required" }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        user: { id: "u1", username: "alice", avatarUrl: null, createdAt: "2026-01-01T00:00:00.000Z" },
      }), { status: 201, headers: { "Content-Type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ notes: [] }), { status: 200, headers: { "Content-Type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        note: {
          id: "n1",
          title: "新笔记",
          content: "",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      }), { status: 201, headers: { "Content-Type": "application/json" } }));

    render(<App />);
    await screen.findByText("欢迎回来");
    fireEvent.click(screen.getByText("没有账号？创建一个"));
    expect(screen.getByText("创建你的笔记空间")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("用户名"), { target: { value: "alice" } });
    fireEvent.change(screen.getByLabelText("密码"), { target: { value: "secret1" } });
    fireEvent.click(screen.getByRole("button", { name: "注册" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/register", expect.objectContaining({ method: "POST" })));
    await screen.findByText("设置你的头像");
    expect(screen.getByAltText("头像预览")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "使用默认头像" }));
    await screen.findByText("给笔记本取个名字");
    fireEvent.change(screen.getByLabelText("笔记本名称"), { target: { value: "Alice 的笔记" } });
    fireEvent.click(screen.getByRole("button", { name: "保存名称" }));
    await screen.findByText("Alice 的笔记");
  });

  it("可以从登录页重置密码后返回登录", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "Authentication required" }), { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    render(<App />);
    await screen.findByText("欢迎回来");
    fireEvent.click(screen.getByRole("button", { name: "忘记密码？" }));
    expect(screen.getByRole("heading", { name: "重置密码" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("用户名"), { target: { value: "alice" } });
    fireEvent.change(screen.getByLabelText("密码"), { target: { value: "new-secret" } });
    fireEvent.change(screen.getByLabelText("确认新密码"), { target: { value: "new-secret" } });
    fireEvent.click(screen.getByRole("button", { name: "重置密码" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/reset-password",
      expect.objectContaining({ method: "POST" }),
    ));
    expect(await screen.findByText("密码已重置，请使用新密码登录")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "欢迎回来" })).toBeInTheDocument();
  });

  it("密码过短时使用页面提示而不发起登录请求", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "Authentication required" }), { status: 401 }));

    render(<App />);
    await screen.findByText("欢迎回来");
    fireEvent.change(screen.getByLabelText("用户名"), { target: { value: "alice" } });
    fireEvent.change(screen.getByLabelText("密码"), { target: { value: "123" } });
    fireEvent.click(screen.getByRole("button", { name: "登录" }));

    expect(screen.getByRole("alert")).toHaveTextContent("用户名或密码格式不正确");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
