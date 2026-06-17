(function () {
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
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || "请求失败");
    }
    return response.json();
  }

  const form = document.getElementById("profileForm");
  const usernameInput = document.getElementById("profileUsername");
  const message = document.getElementById("profileMessage");
  if (!form || !usernameInput || !message) return;

  async function loadProfile() {
    try {
      const payload = await requestJson("/api/me");
      usernameInput.value = payload.user?.username || "";
      usernameInput.focus();
      usernameInput.select();
    } catch (error) {
      message.textContent = error.message;
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    message.textContent = "";
    const username = usernameInput.value.trim();
    if (username.length < 3) {
      message.textContent = "用户名至少需要 3 个字符";
      return;
    }

    try {
      await requestJson("/api/me", {
        method: "PUT",
        body: JSON.stringify({ username }),
      });
      message.textContent = "已保存，正在返回...";
      window.location.href = "index.html";
    } catch (error) {
      message.textContent = error.message === "Username already exists"
        ? "用户名已被占用"
        : "保存失败，请稍后再试";
    }
  });

  loadProfile();
})();
