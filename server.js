const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const PLANS = require("./pricing.js");

const EMAIL = (process.env.ADMIN_EMAIL || "admin@zentrocloud.in").toLowerCase();
const PASS = process.env.ADMIN_PASSWORD || "";
const DOMAIN = "@zentrocloud.in";
const isCompany = e => /^[a-z0-9._+-]+@zentrocloud\.in$/.test(e);
const isValidEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

if (!process.env.DATABASE_URL || !isCompany(EMAIL)) {
  console.error("Set DATABASE_URL (from neon.tech). ADMIN_EMAIL must end with " + DOMAIN);
  process.exit(1);
}

const { Pool } = require("pg");
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
pool.on("error", e => console.error("DB error:", e.message));

let db = {
  admins: [],
  users: [],
  orders: [],
  pay: { upi: "", qr: "" },
  site: { xmas: true, hero: "", images: [] }
};
let queue = Promise.resolve();

const save = () => {
  const next = queue.then(() =>
    pool.query("UPDATE store SET data=$1 WHERE id=1", [JSON.stringify(db)])
  );
  queue = next.catch(() => {});
  return next;
};

async function init() {
  await pool.query("CREATE TABLE IF NOT EXISTS store (id int PRIMARY KEY, data jsonb NOT NULL)");
  await pool.query("INSERT INTO store VALUES (1,$1) ON CONFLICT (id) DO NOTHING", [JSON.stringify(db)]);
  const row = (await pool.query("SELECT data FROM store WHERE id=1")).rows[0];
  db = { ...db, ...row.data };
  db.users = Array.isArray(db.users) ? db.users : [];
  db.admins = Array.isArray(db.admins) ? db.admins : [];
  db.orders = Array.isArray(db.orders) ? db.orders : [];
  db.pay = db.pay || { upi: "", qr: "" };
  db.site = db.site || { xmas: true, hero: "", images: [] };
}

const PERMS = ["orders", "payments", "admins", "settings"];
const sessions = new Map();
const hits = new Map();

const hash = (p, salt) => crypto.scryptSync(p, salt, 32).toString("hex");
const same = (a, b) =>
  crypto.timingSafeEqual(
    crypto.createHash("sha256").update(a).digest(),
    crypto.createHash("sha256").update(b).digest()
  );
const limited = (key, max) => {
  const now = Date.now();
  const a = (hits.get(key) || []).filter(t => now - t < 6e5);
  a.push(now);
  hits.set(key, a);
  return a.length > max;
};

function authenticate(email, password) {
  if (email === EMAIL) {
    if (!PASS || !same(password, PASS)) return null;
    return { email: EMAIL, role: "superadmin", perms: PERMS, name: "Owner" };
  }
  const admin = isCompany(email) && db.admins.find(x => x.email === email);
  if (admin && same(hash(password, admin.salt), admin.hash)) {
    return { email: admin.email, role: "admin", perms: admin.perms || [], name: admin.email.split("@")[0] };
  }
  const user = db.users.find(x => x.email === email);
  if (user && same(hash(password, user.salt), user.hash)) {
    return { email: user.email, role: "user", perms: [], name: user.name || user.email.split("@")[0] };
  }
  return null;
}

function getSession(req) {
  const sid = (req.headers.cookie || "").match(/sid=(\w+)/)?.[1];
  const s = sessions.get(sid);
  if (!s || s.until < Date.now()) return null;
  if (s.email === EMAIL) return { email: EMAIL, role: "superadmin", perms: PERMS, name: "Owner", sid };
  const admin = db.admins.find(a => a.email === s.email);
  if (admin) return { email: admin.email, role: "admin", perms: admin.perms || [], name: admin.email.split("@")[0], sid };
  const user = db.users.find(u => u.email === s.email);
  if (user) return { email: user.email, role: "user", perms: [], name: user.name || user.email.split("@")[0], sid };
  return null;
}

const staticFiles = {
  "index.html": "text/html; charset=utf-8",
  "style.css": "text/css; charset=utf-8",
  "app.js": "text/javascript; charset=utf-8",
  "pricing.js": "text/javascript; charset=utf-8",
  "admin.html": "text/html; charset=utf-8",
  "admin.js": "text/javascript; charset=utf-8",
  "admin.css": "text/css; charset=utf-8",
  "logo.webp": "image/webp",
  "logo.png": "image/png",
  "scene.svg": "image/svg+xml",
  "scene.png": "image/png"
};

const isBeforeOrOnDec27 = () => {
  const now = new Date();
  const m = now.getMonth() + 1;
  const d = now.getDate();
  return m === 12 && d <= 27;
};

const server = http.createServer((req, res) => {
  const url = req.url.split("?")[0];
  const send = (code, obj, head = {}) => {
    res.writeHead(code, { "Content-Type": "application/json", ...head });
    res.end(JSON.stringify(obj));
  };

  if (!url.startsWith("/api/")) {
    const name = url === "/admin" ? "admin.html" : url.slice(1) || "index.html";
    if (!Object.hasOwn(staticFiles, name)) {
      res.writeHead(404);
      return res.end("Not found");
    }
    const fp = path.join(__dirname, name);
    if (!fs.existsSync(fp)) {
      res.writeHead(404);
      return res.end("Not found");
    }
    res.writeHead(200, { "Content-Type": staticFiles[name] });
    return fs.createReadStream(fp).pipe(res);
  }

  let raw = "";
  req.on("data", c => {
    raw += c;
    if (raw.length > 2e6) req.destroy();
  });

  req.on("end", async () => {
    try {
      const b = raw ? JSON.parse(raw) : {};
      const str = (v, n = 120) => String(v || "").trim().slice(0, n);
      const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress).split(",").pop().trim();
      const route = req.method + " " + url;
      const secureCookie = req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";

      if (route === "GET /api/site") {
        const s = db.site || { xmas: true, hero: "", images: [] };
        return send(200, { ...s, xmasActive: Boolean(s.xmas) && isBeforeOrOnDec27() });
      }
      if (route === "GET /api/pay") return send(200, db.pay);

      if (route === "POST /api/signup") {
        if (limited("s" + ip, 8)) return send(429, { error: "Too many sign-ups. Please wait a few minutes." });
        const name = str(b.name, 60);
        const email = str(b.email, 100).toLowerCase();
        const password = String(b.password || "");
        if (!name || !isValidEmail(email)) return send(400, { error: "Enter a valid name and email address." });
        if (isCompany(email)) return send(400, { error: "@zentrocloud.in emails are reserved for staff." });
        if (password.length < 6) return send(400, { error: "Password must be at least 6 characters." });
        if (db.users.some(u => u.email === email) || db.admins.some(a => a.email === email) || email === EMAIL) {
          return send(400, { error: "An account with this email already exists." });
        }
        const salt = crypto.randomBytes(16).toString("hex");
        db.users.push({ name, email, salt, hash: hash(password, salt), at: new Date().toISOString() });
        await save();
        const sid = crypto.randomBytes(24).toString("hex");
        sessions.set(sid, { email, until: Date.now() + 288e5 });
        return send(
          200,
          { email, name, role: "user", perms: [], isAdmin: false },
          { "Set-Cookie": `sid=${sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${secureCookie}` }
        );
      }

      if (route === "POST /api/login") {
        if (limited("l" + ip, 10)) return send(429, { error: "Too many login attempts. Wait 10 minutes." });
        const email = str(b.email, 100).toLowerCase();
        const auth = authenticate(email, String(b.password || ""));
        if (!auth) return send(401, { error: "Wrong email or password." });
        const sid = crypto.randomBytes(24).toString("hex");
        sessions.set(sid, { email: auth.email, until: Date.now() + 288e5 });
        const isAdmin = auth.role === "admin" || auth.role === "superadmin";
        return send(
          200,
          { email: auth.email, name: auth.name, role: auth.role, perms: auth.perms, isAdmin },
          { "Set-Cookie": `sid=${sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${secureCookie}` }
        );
      }

      if (route === "POST /api/logout") {
        const sid = (req.headers.cookie || "").match(/sid=(\w+)/)?.[1];
        if (sid) sessions.delete(sid);
        return send(200, {}, { "Set-Cookie": `sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secureCookie}` });
      }

      const me = getSession(req);
      if (route === "GET /api/me") {
        if (!me) return send(401, { error: "Not signed in." });
        const isAdmin = me.role === "admin" || me.role === "superadmin";
        const can = p => me.perms.includes(p);
        return send(200, {
          email: me.email,
          name: me.name,
          role: me.role,
          isAdmin,
          perms: me.perms,
          myOrders: db.orders.filter(o => o.userEmail === me.email),
          orders: isAdmin && can("orders") ? db.orders : [],
          admins: isAdmin && can("admins") ? db.admins.map(a => ({ email: a.email, perms: a.perms })) : [],
          usersCount: isAdmin ? db.users.length : 0
        });
      }

      if (!me) return send(401, { error: "Please sign in first." });

      if (route === "POST /api/orders") {
        if (limited("o" + ip, 10)) return send(429, { error: "Too many orders. Try again later." });
        const isCustom = b.type === "Custom Request";
        const plan = isCustom ? { name: str(b.plan || "Custom Soft-Host", 60), price: 0 } : PLANS[b.type]?.list.find(p => p.name === b.plan);
        const discord = str(b.discord, 80);
        const utr = str(b.utr || (isCustom ? "CUSTOM" : ""), 80);
        const notes = str(b.notes, 400);
        if (!plan || !discord || !utr) {
          return send(400, { error: "Fill in your Discord username and UPI reference number." });
        }
        const o = {
          id: "ZC-" + crypto.randomBytes(3).toString("hex").toUpperCase(),
          type: b.type,
          plan: plan.name,
          price: plan.price,
          discord,
          utr,
          notes,
          userEmail: me.email,
          userName: me.name,
          status: "Pending",
          at: new Date().toISOString()
        };
        db.orders.unshift(o);
        await save();
        return send(200, { id: o.id });
      }

      const can = p => (me.role === "superadmin" || me.role === "admin") && me.perms.includes(p);
      const no = () => send(403, { error: "You don't have permission for that." });

      if (route === "POST /api/site") {
        if (!can("settings")) return no();
        const link = v => {
          const u = str(v, 500);
          return /^https:\/\/[^\s"'<>()\\]+$/.test(u) ? u : "";
        };
        db.site = {
          xmas: !!b.xmas,
          hero: link(b.hero),
          images: (Array.isArray(b.images) ? b.images : []).map(link).filter(Boolean).slice(0, 6)
        };
        await save();
        return send(200, { ...db.site, xmasActive: Boolean(db.site.xmas) && isBeforeOrOnDec27() });
      }

      if (route === "POST /api/status") {
        if (!can("orders")) return no();
        const o = db.orders.find(x => x.id === b.id);
        if (o && ["Pending", "Paid", "Panel sent", "Rejected"].includes(b.status)) {
          o.status = b.status;
          await save();
        }
        return send(200, {});
      }

      if (route === "POST /api/pay") {
        if (!can("payments")) return no();
        if (b.qr && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(b.qr)) {
          return send(400, { error: "Use a PNG, JPG or WebP image." });
        }
        db.pay = { upi: str(b.upi, 120), qr: b.qr || db.pay.qr };
        await save();
        return send(200, {});
      }

      if (route === "POST /api/admins") {
        if (!can("admins")) return no();
        const email = str(b.email, 100).toLowerCase();
        const password = String(b.password || "");
        const perms = PERMS.filter(p => b.perms?.includes(p) && can(p));
        if (!isCompany(email) || password.length < 8 || email === EMAIL || db.admins.some(a => a.email === email)) {
          return send(400, { error: "Use a new @zentrocloud.in email and a password of 8+ characters." });
        }
        const salt = crypto.randomBytes(16).toString("hex");
        db.admins.push({ email, perms, salt, hash: hash(password, salt) });
        await save();
        return send(200, {});
      }

      if (route === "POST /api/remove") {
        if (me.role !== "superadmin") return no();
        db.admins = db.admins.filter(a => a.email !== b.email);
        await save();
        return send(200, {});
      }

      send(404, { error: "Not found" });
    } catch (e) {
      console.error(e);
      send(400, { error: "Request failed." });
    }
  });
});

init()
  .then(() => server.listen(process.env.PORT || 3000, () => console.log("Zentrocloud running on port", process.env.PORT || 3000)))
  .catch(e => {
    console.error("Database connection failed:", e.message);
    process.exit(1);
  });
