(function () {
  async function submitAuth(path, form, errorElement) {
    errorElement.textContent = "";
    const payload = {
      username: form.username.value.trim(),
      password: form.password.value,
    };

    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || "请求失败");
      }
      window.location.href = "index.html";
    } catch (error) {
      errorElement.textContent = error.message;
    }
  }

  const form = document.querySelector("[data-auth-form]");
  const errorElement = document.querySelector("[data-auth-error]");
  if (!form || !errorElement) return;

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    submitAuth(form.dataset.authForm, form, errorElement);
  });
})();
