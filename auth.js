// Accounts, sessions and permissions.
//
// - Registered users live in the app_users table. Passwords are stored only as
//   salted scrypt hashes.
// - The original admin (APP_USERNAME / APP_PASSWORD) keeps working and is not
//   stored in the database.
// - A login creates a random session token. The browser holds it in an
//   HttpOnly cookie; the database holds only a hash of it.
const crypto = require("crypto");
const express = require("express");
const { promisify } = require("util");
const db = require("./db");

const scrypt = promisify(crypto.scrypt);
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const SESSION_DAYS = 7;
const COOKIE = "session";

const sha256 = value => crypto.createHash("sha256").update(value).digest();
const safeEqual = (a, b) => crypto.timingSafeEqual(sha256(a), sha256(b));


// ---------- Database tables (only ever created, never altered or dropped) ----------

let schemaReady;

function ensureSchema() {
    if (!schemaReady) {
        schemaReady = (async() => {
            await db.query(`
                CREATE TABLE IF NOT EXISTS app_users (
                    user_id INT AUTO_INCREMENT PRIMARY KEY,
                    full_name VARCHAR(100) NOT NULL,
                    email VARCHAR(254) NOT NULL UNIQUE,
                    username VARCHAR(30) NOT NULL UNIQUE,
                    password_hash VARCHAR(255) NOT NULL,
                    role ENUM('user', 'admin') NOT NULL DEFAULT 'user',
                    is_active BOOLEAN NOT NULL DEFAULT TRUE,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                ) DEFAULT CHARSET = utf8mb4
            `);
            // Only APP_USERNAME / APP_PASSWORD is an administrator.
            // Downgrade any previously promoted registered accounts.
            await db.query("UPDATE app_users SET role = 'user' WHERE role <> 'user'");
            await db.query(`
                CREATE TABLE IF NOT EXISTS app_sessions (
                    token_hash CHAR(64) PRIMARY KEY,
                    user_id INT NULL,
                    expires_at DATETIME NOT NULL,
                    FOREIGN KEY (user_id) REFERENCES app_users (user_id)
                        ON DELETE CASCADE
                )
            `);
        })().catch(error => {
            schemaReady = undefined; // try again on the next request
            throw error;
        });
    }

    return schemaReady;
}


// ---------- Passwords ----------

async function hashPassword(password) {
    const salt = crypto.randomBytes(16);
    const hash = await scrypt(password, salt, 64, SCRYPT);
    return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

async function verifyPassword(password, stored) {
    const [, salt, hash] = stored.split("$");
    const expected = Buffer.from(hash, "base64");
    const actual = await scrypt(
        password, Buffer.from(salt, "base64"), expected.length, SCRYPT
    );
    return crypto.timingSafeEqual(actual, expected);
}

// Used when no account matches, so both cases take the same time.
const dummyHash = hashPassword(crypto.randomBytes(16).toString("hex"));


// ---------- Sessions ----------

function readToken(req) {
    const match = (req.headers.cookie || "")
        .match(new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{43})(?:;|$)`));
    return match ? match[1] : null;
}

const userTokenHash = token => sha256(token).toString("hex");

// Keyed with the admin password, so changing it ends the admin's old sessions.
const adminTokenHash = token => crypto
    .createHmac("sha256", process.env.APP_PASSWORD || "")
    .update(token)
    .digest("hex");

const cookieOptions = req => ({
    httpOnly: true,
    sameSite: "lax",
    secure: req.secure,
    path: "/"
});

async function startSession(req, res, userId) {
    const token = crypto.randomBytes(32).toString("base64url");

    await db.query("DELETE FROM app_sessions WHERE expires_at <= NOW()");
    await db.query(
        `INSERT INTO app_sessions (token_hash, user_id, expires_at)
         VALUES (?, ?, NOW() + INTERVAL ${SESSION_DAYS} DAY)`,
        [userId ? userTokenHash(token) : adminTokenHash(token), userId]
    );

    res.cookie(COOKIE, token, {
        ...cookieOptions(req),
        maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000
    });
}

function mainAdmin() {
    const { APP_USERNAME } = process.env;
    return {
        id: null, name: "Administrator", username: APP_USERNAME, role: "admin"
    };
}

// The signed-in user, read fresh on every request so that disabling an account
// or changing a role takes effect immediately.
async function currentUser(req) {
    const token = readToken(req);
    if (!token) return null;

    await ensureSchema();

    const [rows] = await db.query(
        `SELECT s.token_hash, s.user_id, u.full_name, u.username, u.role,
                u.is_active
         FROM app_sessions s
         LEFT JOIN app_users u ON u.user_id = s.user_id
         WHERE s.token_hash IN (?, ?) AND s.expires_at > NOW()`,
        [userTokenHash(token), adminTokenHash(token)]
    );
    const session = rows[0];
    if (!session) return null;

    if (session.user_id === null) {
        const { APP_USERNAME, APP_PASSWORD } = process.env;
        return APP_USERNAME && APP_PASSWORD &&
            session.token_hash === adminTokenHash(token) ? mainAdmin() : null;
    }

    return session.is_active ? {
        id: session.user_id,
        name: session.full_name,
        username: session.username,
        role: session.role
    } : null;
}

async function requireLogin(req, res, next) {
    req.user = await currentUser(req);
    if (req.user) return next();

    if (req.path.startsWith("/api/")) {
        return res.status(401).json({ message: "Please log in." });
    }
    res.redirect("/login");
}

function requireAdmin(req, res, next) {
    if (req.user.role === "admin") return next();

    if (req.originalUrl.startsWith("/api/")) {
        return res.status(403).json({ message: "Admin access is required." });
    }
    res.redirect("/");
}


// ---------- Limits on repeated attempts (kept in memory) ----------

const attempts = new Map();
const WINDOW_MS = 15 * 60 * 1000;

function hits(key) {
    const entry = attempts.get(key);
    return entry && entry.until > Date.now() ? entry.count : 0;
}

function addHit(key) {
    const count = hits(key);
    attempts.set(key, {
        count: count + 1,
        until: count ? attempts.get(key).until : Date.now() + WINDOW_MS
    });
}

setInterval(() => {
    for (const [key, entry] of attempts) {
        if (entry.until <= Date.now()) attempts.delete(key);
    }
}, WINDOW_MS).unref();

const tooMany = res => res.status(429).json({
    message: "Too many attempts. Please wait 15 minutes and try again."
});


// ---------- Input checks ----------

const text = value => (typeof value === "string" ? value.trim() : "");

function profileError(name, email) {
    if (name.length < 2 || name.length > 100) {
        return "Name must be 2 to 100 characters.";
    }
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return "Please enter a valid email address.";
    }
    return null;
}

function passwordError(password) {
    if (typeof password !== "string" || password.length < 8 ||
        password.length > 128) {
        return "Password must be 8 to 128 characters.";
    }
    return null;
}


// ---------- Sign up, log in, log out ----------

const publicRoutes = express.Router();

publicRoutes.post("/api/auth/register", async(req, res) => {
    const name = text(req.body?.name);
    const email = text(req.body?.email).toLowerCase();
    const username = text(req.body?.username);
    const password = req.body?.password;

    const problem = profileError(name, email) ||
        (!/^[A-Za-z0-9_.-]{3,30}$/.test(username) ?
            "Username must be 3 to 30 letters, numbers, dots, dashes or underscores." :
            null) ||
        passwordError(password);
    if (problem) return res.status(400).json({ message: problem });

    const limitKey = `register:${req.ip}`;
    if (hits(limitKey) >= 10) return tooMany(res);

    const taken = () => res.status(409).json({
        message: "That username or email is already registered."
    });

    const adminName = (process.env.APP_USERNAME || "").toLowerCase();
    if (username.toLowerCase() === adminName || email === adminName) {
        return taken();
    }

    await ensureSchema();
    addHit(limitKey);

    try {
        // New accounts are always ordinary users; only an admin changes roles.
        await db.query(
            `INSERT INTO app_users (full_name, email, username, password_hash)
             VALUES (?, ?, ?, ?)`,
            [name, email, username, await hashPassword(password)]
        );
    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") return taken();
        throw error;
    }

    res.status(201).json({ message: "Account created. You can now log in." });
});

publicRoutes.post("/api/auth/login", async(req, res) => {
    const username = text(req.body?.username);
    const password = req.body?.password;

    if (!username || typeof password !== "string" || !password ||
        username.length > 254 || password.length > 1024) {
        return res.status(400).json({
            message: "Enter your username and password."
        });
    }

    const accountKey = `login:${req.ip}:${username.toLowerCase()}`;
    const addressKey = `login:${req.ip}`;
    if (hits(accountKey) >= 8 || hits(addressKey) >= 30) return tooMany(res);

    await ensureSchema();

    const { APP_USERNAME, APP_PASSWORD } = process.env;

    if (APP_USERNAME && APP_PASSWORD && username === APP_USERNAME) {
        if (safeEqual(password, APP_PASSWORD)) {
            attempts.delete(accountKey);
            await startSession(req, res, null);
            return res.json({ user: mainAdmin() });
        }
    } else {
        const [rows] = await db.query(
            `SELECT user_id, password_hash, is_active FROM app_users
             WHERE username = ? OR email = ? LIMIT 1`,
            [username, username]
        );
        const user = rows[0];
        const matches = await verifyPassword(
            password, user ? user.password_hash : await dummyHash
        );

        if (user && matches) {
            if (!user.is_active) {
                return res.status(403).json({
                    message: "This account has been disabled by an admin."
                });
            }
            attempts.delete(accountKey);
            await startSession(req, res, user.user_id);
            return res.json({ message: "Logged in." });
        }
    }

    addHit(accountKey);
    addHit(addressKey);
    res.status(401).json({ message: "Incorrect username or password." });
});


// ---------- Signed-in routes ----------

const sessionRoutes = express.Router();

sessionRoutes.get("/api/auth/me", (req, res) => {
    res.json({ user: req.user });
});

sessionRoutes.post("/api/auth/logout", async(req, res) => {
    const token = readToken(req);
    await db.query(
        "DELETE FROM app_sessions WHERE token_hash IN (?, ?)",
        [userTokenHash(token), adminTokenHash(token)]
    );
    res.clearCookie(COOKIE, cookieOptions(req));
    res.json({ message: "Logged out." });
});


// ---------- Admin: manage registered accounts ----------

const userRoutes = express.Router();
userRoutes.use("/api/users", requireAdmin);

userRoutes.get("/api/users", async(req, res) => {
    const [rows] = await db.query(
        `SELECT user_id, full_name, email, username, role, is_active,
                DATE_FORMAT(created_at, '%Y-%m-%d') AS created_at
         FROM app_users ORDER BY user_id DESC`
    );
    res.json(rows);
});

// Checks the :id of an account route. Admins cannot change their own account
// here, so they cannot lock themselves out.
async function targetUser(req, res) {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ message: "Invalid user ID." });
        return null;
    }
    if (id === req.user.id) {
        res.status(400).json({
            message: "You cannot change or delete your own account here."
        });
        return null;
    }

    const [rows] = await db.query(
        "SELECT user_id FROM app_users WHERE user_id = ?", [id]
    );
    if (!rows.length) {
        res.status(404).json({ message: "User not found." });
        return null;
    }
    return id;
}

userRoutes.put("/api/users/:id", async(req, res) => {
    const id = await targetUser(req, res);
    if (!id) return;

    const name = text(req.body?.name);
    const email = text(req.body?.email).toLowerCase();
    const { role, is_active: isActive } = req.body || {};

    const problem = profileError(name, email) ||
        (role !== "user" ? "Registered accounts must remain read-only users." : null) ||
        (typeof isActive !== "boolean" ? "Status is not valid." : null);
    if (problem) return res.status(400).json({ message: problem });

    try {
        await db.query(
            `UPDATE app_users SET full_name = ?, email = ?, role = ?,
                    is_active = ? WHERE user_id = ?`,
            [name, email, "user", isActive, id]
        );
    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                message: "That email is already registered."
            });
        }
        throw error;
    }

    if (!isActive) {
        await db.query("DELETE FROM app_sessions WHERE user_id = ?", [id]);
    }
    res.json({ message: "User updated." });
});

userRoutes.put("/api/users/:id/password", async(req, res) => {
    const id = await targetUser(req, res);
    if (!id) return;

    const problem = passwordError(req.body?.password);
    if (problem) return res.status(400).json({ message: problem });

    await db.query(
        "UPDATE app_users SET password_hash = ? WHERE user_id = ?",
        [await hashPassword(req.body.password), id]
    );
    await db.query("DELETE FROM app_sessions WHERE user_id = ?", [id]);
    res.json({ message: "Password changed." });
});

userRoutes.delete("/api/users/:id", async(req, res) => {
    const id = await targetUser(req, res);
    if (!id) return;

    await db.query("DELETE FROM app_users WHERE user_id = ?", [id]);
    res.json({ message: "User deleted." });
});


module.exports = {
    ensureSchema,
    currentUser,
    requireLogin,
    requireAdmin,
    publicRoutes,
    sessionRoutes,
    userRoutes
};
