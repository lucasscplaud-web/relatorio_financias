const DB_KEY = "finance_app_db_v3";
const LEGACY_DB_KEY = "finance_app_db_v2";

function getSeedUsers() {
  const users = Array.isArray(window.APP_USERS) ? window.APP_USERS : [];
  if (!users.length) {
    return [{
      id: "user-admin",
      username: "admin",
      password: "admin1234",
      name: "Administrador",
      role: "admin"
    }];
  }
  return users;
}

function buildInitialDb(users = getSeedUsers()) {
  const data = Object.fromEntries(users.map((user) => [user.id, {
    months: {},
    settings: { goal: 0 }
  }]));

  return {
    users,
    session: null,
    data
  };
}

function migrateLegacyDb() {
  try {
    const legacyRaw = localStorage.getItem(LEGACY_DB_KEY);
    if (!legacyRaw) return null;
    const legacy = JSON.parse(legacyRaw);
    if (!legacy || !Array.isArray(legacy.users) || !legacy.data) return null;
    const normalized = {
      users: legacy.users,
      session: legacy.session || null,
      data: legacy.data
    };
    localStorage.setItem(DB_KEY, JSON.stringify(normalized));
    return normalized;
  } catch (_) {
    return null;
  }
}

function ensureDbConsistency(db) {
  const seedUsers = getSeedUsers();
  const usersById = new Map((db.users || []).map((user) => [user.id, user]));

  seedUsers.forEach((seed) => {
    const existing = usersById.get(seed.id);
    if (!existing) {
      db.users.push(seed);
      db.data[seed.id] = db.data[seed.id] || { months: {}, settings: { goal: 0 } };
      return;
    }
    existing.username = seed.username;
    existing.name = seed.name;
    existing.role = seed.role;
    if (typeof existing.password !== "string" || !existing.password) {
      existing.password = seed.password;
    }
    db.data[existing.id] = db.data[existing.id] || { months: {}, settings: { goal: 0 } };
  });

  db.users = db.users.filter((user) => user && user.id && user.username);
  db.users.forEach((user) => {
    if (!db.data[user.id]) {
      db.data[user.id] = { months: {}, settings: { goal: 0 } };
    }
  });
}

function readDb() {
  let parsed = null;
  try {
    const raw = localStorage.getItem(DB_KEY);
    parsed = raw ? JSON.parse(raw) : null;
  } catch (_) {
    parsed = null;
  }

  if (!parsed || !Array.isArray(parsed.users) || typeof parsed.data !== "object") {
    parsed = migrateLegacyDb() || buildInitialDb();
  }

  if (!Array.isArray(parsed.users)) parsed.users = [];
  if (!parsed.data || typeof parsed.data !== "object") parsed.data = {};

  ensureDbConsistency(parsed);
  writeDb(parsed);
  return parsed;
}

function writeDb(db) {
  localStorage.setItem(DB_KEY, JSON.stringify(db));
}

function getSession() {
  return readDb().session;
}

function setSession(userId) {
  const db = readDb();
  db.session = userId;
  writeDb(db);
}

function logout() {
  const db = readDb();
  db.session = null;
  writeDb(db);
}

function authenticate(username, password) {
  const db = readDb();
  return db.users.find((u) => u.username === username && u.password === password) || null;
}

function getUserById(userId) {
  const db = readDb();
  return db.users.find((u) => u.id === userId);
}

function updatePassword(userId, currentPassword, nextPassword) {
  const db = readDb();
  const user = db.users.find((entry) => entry.id === userId);
  if (!user) throw new Error("Usuário não encontrado.");
  if (user.password !== currentPassword) throw new Error("Senha atual incorreta.");
  user.password = nextPassword;
  writeDb(db);
}

function getOrCreateUserData(userId) {
  const db = readDb();
  if (!db.data[userId]) {
    db.data[userId] = { months: {}, settings: { goal: 0 } };
    writeDb(db);
  }
  return db.data[userId];
}

function saveUserData(userId, userData) {
  const db = readDb();
  db.data[userId] = userData;
  writeDb(db);
}

function downloadBackup() {
  const blob = new Blob([JSON.stringify(readDb(), null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `backup-financeiro-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function restoreBackup(file) {
  return file.text().then((text) => {
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed.users) || !parsed.data) {
      throw new Error("Arquivo de backup inválido.");
    }
    ensureDbConsistency(parsed);
    writeDb(parsed);
  });
}