const crypto = require("crypto");
const express = require("express");
const path = require("path");
const {
  authenticateUser,
  createNote,
  createSession,
  createUser,
  deleteNote,
  deleteSession,
  getNote,
  getSessionUser,
  listNotes,
  listNotesForUser,
  resetPassword,
  updateAvatar,
  updateNote,
  updateUsername,
} = require("./db");

const app = express();
const port = Number(process.env.PORT || 3000);
const staticDir = process.env.STATIC_DIR || __dirname;

app.use(express.json({ limit: "512kb" }));
app.use(express.static(staticDir));

function parseCookies(req) {
  return Object.fromEntries(
    String(req.headers.cookie || "")
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const index = part.indexOf("=");
        return [decodeURIComponent(part.slice(0, index)), decodeURIComponent(part.slice(index + 1))];
      })
  );
}

function setSessionCookie(res, session) {
  const maxAge = Math.max(0, Math.floor((session.expiresAt.getTime() - Date.now()) / 1000));
  res.setHeader(
    "Set-Cookie",
    `session=${encodeURIComponent(session.token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}`
  );
}

function clearSessionCookie(res) {
  res.setHeader("Set-Cookie", "session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0");
}

async function attachUser(req, res, next) {
  try {
    const cookies = parseCookies(req);
    req.user = await getSessionUser(cookies.session);
    req.sessionToken = cookies.session;
    next();
  } catch (error) {
    next(error);
  }
}

function requireUser(req, res, next) {
  if (!req.user) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  next();
}

app.use(attachUser);

app.post("/api/register", async (req, res, next) => {
  try {
    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");
    if (username.length < 3 || password.length < 6) {
      res.status(400).json({ error: "Username or password is too short" });
      return;
    }
    const user = await createUser(username, password);
    const session = await createSession(user.id);
    setSessionCookie(res, session);
    res.status(201).json({ user });
  } catch (error) {
    if (error.code === "SQLITE_CONSTRAINT") {
      res.status(409).json({ error: "Username already exists" });
      return;
    }
    next(error);
  }
});

app.post("/api/login", async (req, res, next) => {
  try {
    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");
    const user = await authenticateUser(username, password);
    if (!user) {
      res.status(401).json({ error: "Invalid username or password" });
      return;
    }
    const session = await createSession(user.id);
    setSessionCookie(res, session);
    res.json({ user });
  } catch (error) {
    next(error);
  }
});

app.post("/api/reset-password", async (req, res, next) => {
  try {
    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");
    if (username.length < 3 || password.length < 6) {
      res.status(400).json({ error: "Username or password is too short" });
      return;
    }
    await resetPassword(username, password);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.post("/api/logout", async (req, res, next) => {
  try {
    await deleteSession(req.sessionToken);
    clearSessionCookie(res);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.get("/api/me", (req, res) => {
  if (!req.user) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  res.json({ user: req.user });
});

app.put("/api/me", async (req, res, next) => {
  try {
    if (!req.user) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    const username = String(req.body.username || "").trim();
    if (username.length < 3) {
      res.status(400).json({ error: "Username is too short" });
      return;
    }
    const user = await updateUsername(req.user.id, username);
    res.json({ user });
  } catch (error) {
    if (error.code === "SQLITE_CONSTRAINT") {
      res.status(409).json({ error: "Username already exists" });
      return;
    }
    next(error);
  }
});

app.put("/api/me/avatar", requireUser, async (req, res, next) => {
  try {
    const avatarUrl = req.body.avatarUrl;
    if (avatarUrl !== null && (
      typeof avatarUrl !== "string"
      || !/^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(avatarUrl)
      || avatarUrl.length > 400000
    )) {
      res.status(400).json({ error: "Invalid avatar image" });
      return;
    }
    const user = await updateAvatar(req.user.id, avatarUrl);
    res.json({ user });
  } catch (error) {
    next(error);
  }
});

app.get("/api/notes", async (req, res, next) => {
  try {
    if (!req.user) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    res.json({ notes: await listNotesForUser(req.user.id) });
  } catch (error) {
    next(error);
  }
});

app.get("/api/notes/:id", requireUser, async (req, res, next) => {
  try {
    const note = await getNote(req.params.id, req.user.id);
    if (!note) {
      res.status(404).json({ error: "Note not found" });
      return;
    }
    res.json({ note });
  } catch (error) {
    next(error);
  }
});

app.post("/api/notes", requireUser, async (req, res, next) => {
  try {
    const note = await createNote({
      id: req.body.id || crypto.randomUUID(),
      userId: req.user.id,
      title: req.body.title || "",
      content: req.body.content || "",
      createdAt: req.body.createdAt,
      updatedAt: req.body.updatedAt,
    });
    res.status(201).json({ note });
  } catch (error) {
    next(error);
  }
});

app.put("/api/notes/:id", requireUser, async (req, res, next) => {
  try {
    const note = await updateNote(req.params.id, req.user.id, {
      title: req.body.title,
      content: req.body.content,
    });
    if (!note) {
      res.status(404).json({ error: "Note not found" });
      return;
    }
    res.json({ note });
  } catch (error) {
    next(error);
  }
});

app.delete("/api/notes/:id", requireUser, async (req, res, next) => {
  try {
    const deleted = await deleteNote(req.params.id, req.user.id);
    if (!deleted) {
      res.status(404).json({ error: "Note not found" });
      return;
    }
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.get("*", (req, res) => {
  res.sendFile(path.join(staticDir, "index.html"));
});

app.use((error, req, res, next) => {
  console.error(error);
  res.status(500).json({ error: "Internal server error" });
});

if (require.main === module) {
  app.listen(port, () => {
    console.log(`HNote 后端已启动：http://localhost:${port}`);
  });
}

module.exports = app;
