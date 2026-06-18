const assert = require("assert");
const http = require("http");

process.env.DB_PATH = ":memory:";

const app = require("./server");
const { close } = require("./db");

function request(baseUrl, path, options = {}) {
  return fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
}

async function requestWithCookie(baseUrl, path, cookie, options = {}) {
  return request(baseUrl, path, {
    ...options,
    headers: {
      Cookie: cookie,
      ...(options.headers || {}),
    },
  });
}

function sessionCookie(response) {
  const cookie = response.headers.get("set-cookie");
  assert(cookie, "missing session cookie");
  return cookie.split(";")[0];
}

async function run() {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    let response = await request(baseUrl, "/api/notes");
    assert.strictEqual(response.status, 401);

    response = await request(baseUrl, "/api/register", {
      method: "POST",
      body: JSON.stringify({ username: "alice", password: "secret1" }),
    });
    assert.strictEqual(response.status, 201);
    const aliceCookie = sessionCookie(response);

    response = await request(baseUrl, "/api/register", {
      method: "POST",
      body: JSON.stringify({ username: "bob", password: "secret2" }),
    });
    assert.strictEqual(response.status, 201);
    const bobCookie = sessionCookie(response);

    response = await request(baseUrl, "/api/me", {
      method: "PUT",
      body: JSON.stringify({ username: "guest" }),
    });
    assert.strictEqual(response.status, 401);

    response = await request(baseUrl, "/api/me/avatar", {
      method: "PUT",
      body: JSON.stringify({ avatarUrl: "data:image/png;base64,YQ==" }),
    });
    assert.strictEqual(response.status, 401);

    response = await requestWithCookie(baseUrl, "/api/me", aliceCookie, {
      method: "PUT",
      body: JSON.stringify({ username: "alice2" }),
    });
    assert.strictEqual(response.status, 200);
    let userPayload = await response.json();
    assert.strictEqual(userPayload.user.username, "alice2");

    response = await requestWithCookie(baseUrl, "/api/me", aliceCookie, {
      method: "PUT",
      body: JSON.stringify({ username: "bob" }),
    });
    assert.strictEqual(response.status, 409);

    response = await requestWithCookie(baseUrl, "/api/me", aliceCookie);
    userPayload = await response.json();
    assert.strictEqual(userPayload.user.username, "alice2");
    assert.strictEqual(userPayload.user.avatarUrl, null);

    response = await requestWithCookie(baseUrl, "/api/me/avatar", aliceCookie, {
      method: "PUT",
      body: JSON.stringify({ avatarUrl: "not-an-image" }),
    });
    assert.strictEqual(response.status, 400);

    const avatarUrl = "data:image/png;base64,YQ==";
    response = await requestWithCookie(baseUrl, "/api/me/avatar", aliceCookie, {
      method: "PUT",
      body: JSON.stringify({ avatarUrl }),
    });
    assert.strictEqual(response.status, 200);
    userPayload = await response.json();
    assert.strictEqual(userPayload.user.avatarUrl, avatarUrl);

    response = await requestWithCookie(baseUrl, "/api/me/avatar", aliceCookie, {
      method: "PUT",
      body: JSON.stringify({ avatarUrl: null }),
    });
    assert.strictEqual(response.status, 200);
    userPayload = await response.json();
    assert.strictEqual(userPayload.user.avatarUrl, null);

    response = await requestWithCookie(baseUrl, "/api/notes", aliceCookie);
    assert.strictEqual(response.status, 200);
    assert.deepStrictEqual(await response.json(), { notes: [] });

    response = await requestWithCookie(baseUrl, "/api/notes", aliceCookie, {
      method: "POST",
      body: JSON.stringify({ id: "n1", title: "测试笔记", content: "正文" }),
    });
    assert.strictEqual(response.status, 201);
    let payload = await response.json();
    assert.strictEqual(payload.note.title, "测试笔记");
    assert(payload.note.userId);

    response = await requestWithCookie(baseUrl, "/api/notes/n1", bobCookie);
    assert.strictEqual(response.status, 404);

    response = await requestWithCookie(baseUrl, "/api/notes/n1", bobCookie, {
      method: "PUT",
      body: JSON.stringify({ title: "不该成功" }),
    });
    assert.strictEqual(response.status, 404);

    response = await requestWithCookie(baseUrl, "/api/notes/n1", aliceCookie, {
      method: "PUT",
      body: JSON.stringify({ title: "更新后", content: "新正文" }),
    });
    assert.strictEqual(response.status, 200);
    payload = await response.json();
    assert.strictEqual(payload.note.content, "新正文");

    response = await requestWithCookie(baseUrl, "/api/notes", aliceCookie);
    payload = await response.json();
    assert.strictEqual(payload.notes.length, 1);
    assert.strictEqual(payload.notes[0].title, "更新后");

    response = await requestWithCookie(baseUrl, "/api/notes", bobCookie);
    payload = await response.json();
    assert.strictEqual(payload.notes.length, 0);

    response = await requestWithCookie(baseUrl, "/api/notes/n1", bobCookie, { method: "DELETE" });
    assert.strictEqual(response.status, 404);

    response = await requestWithCookie(baseUrl, "/api/notes/n1", aliceCookie, { method: "DELETE" });
    assert.strictEqual(response.status, 204);

    response = await requestWithCookie(baseUrl, "/api/notes", aliceCookie);
    payload = await response.json();
    assert.strictEqual(payload.notes.length, 0);

    response = await request(baseUrl, "/api/reset-password", {
      method: "POST",
      body: JSON.stringify({ username: "alice2", password: "new-secret" }),
    });
    assert.strictEqual(response.status, 204);

    response = await request(baseUrl, "/api/login", {
      method: "POST",
      body: JSON.stringify({ username: "alice2", password: "secret1" }),
    });
    assert.strictEqual(response.status, 401);

    response = await requestWithCookie(baseUrl, "/api/me", aliceCookie);
    assert.strictEqual(response.status, 401);

    response = await request(baseUrl, "/api/login", {
      method: "POST",
      body: JSON.stringify({ username: "alice2", password: "new-secret" }),
    });
    assert.strictEqual(response.status, 200);

    response = await request(baseUrl, "/api/reset-password", {
      method: "POST",
      body: JSON.stringify({ username: "missing-user", password: "new-secret" }),
    });
    assert.strictEqual(response.status, 204);

    console.log("API tests passed");
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await close();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
