// NODE TV backend: accounts, watch time, reports, Supporter time and the admin panel.
const DAY = 86400, now = () => Math.floor(Date.now() / 1000), today = () => Math.floor((now() + 8 * 3600) / DAY); // days run on Philippine time
const REASONS = ["No picture", "Keeps stopping", "Wrong channel", "Should not be on NODE TV"];
const GRANTS = [3, 5, 10, 15, 20, 30], FREE_FAVS = 20;
const DEF = { trial: "3", price: "50", days: "30", note: "", qr: "" };

class Stop extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const no = (msg, status = 400) => { throw new Stop(status, msg); };
const json = (d, status = 200, h = {}) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...h } });
const enc = new TextEncoder(), hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
const rnd = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async s => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
// The browser already does 300,000 rounds, so this second pass can stay light.
async function lock(key, salt) {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 10000 }, k, 256));
}
function same(a, b) { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1)); return !d; }
const isKey = k => typeof k == "string" && /^[0-9a-f]{64}$/.test(k), isChan = c => typeof c == "string" && /^[\w.@&+-]{2,80}$/.test(c);
const int = (v, lo, hi) => { v = Number(v); return Number.isInteger(v) && v >= lo && v <= hi ? v : null; };
const isSup = u => u.sup_until == -1 || u.sup_until > now();
const cookie = (t, age) => `__Host-tv=${t}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    try {
      if (url.pathname == "/api/health") return json({ ok: true }, 200, { "access-control-allow-origin": "*" });
      const q = (s, ...a) => env.DB.prepare(s).bind(...a);
      if (url.pathname.startsWith("/data/")) {
        if (url.pathname != "/data/channels.json" || !(await who(req, q))) return json({ error: "Sign in to watch." }, 401);
        return env.ASSETS.fetch(req);
      }
      if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
      let b = {};
      if (req.method == "POST") {
        if (req.headers.get("origin") != url.origin) no("Wrong site.", 403);
        const raw = await req.text();
        if (raw.length > 600000) no("That is too large.", 413);
        try { b = JSON.parse(raw || "{}"); } catch { no("Bad request."); }
        if (!b || typeof b != "object") no("Bad request.");
      } else if (req.method != "GET") no("Not allowed.", 405);
      const route = req.method + " " + url.pathname.slice(4), c = { req, env, q, b, url, ip: req.headers.get("cf-connecting-ip") || "local" };
      if (open[route]) return await open[route](c);
      const u = c.u = await who(req, q);
      if (!u) no("Please sign in again.", 401);
      if (u.must_change && route != "POST /password") no("Choose a new password first.", 403);
      if (user[route]) return json(await user[route](c) ?? { ok: true });
      if (u.role == "viewer") no("Admins only.", 403);
      if (admin[route]) return json(await admin[route](c) ?? { ok: true });
      if (u.role != "owner") no("Only the owner can do this.", 403);
      if (owner[route]) return json(await owner[route](c) ?? { ok: true });
      no("Not found.", 404);
    } catch (e) {
      if (e instanceof Stop) return json({ error: e.message }, e.status);
      console.error(e.stack || e);
      return json({ error: "Something went wrong. Please try again." }, 500);
    }
  },
  async scheduled(_, env) {
    await env.DB.batch([env.DB.prepare("DELETE FROM sessions WHERE expires<?").bind(now()), env.DB.prepare("DELETE FROM tries WHERE reset<?").bind(now()), env.DB.prepare("DELETE FROM views WHERE day<?").bind(today() - 90)]);
  }
};

async function who(req, q) {
  const t = /(?:^|; )__Host-tv=([0-9a-f]{64})/.exec(req.headers.get("cookie") || "")?.[1];
  if (!t) return null;
  const u = await q("SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.expires>? AND u.status='active'", await sha(t), now()).first();
  if (u) u.sid = await sha(t);
  return u;
}
async function limit(q, k, max, secs) {
  const r = await q("INSERT INTO tries(k,n,reset) VALUES(?1,1,?2) ON CONFLICT(k) DO UPDATE SET n=CASE WHEN reset<?3 THEN 1 ELSE n+1 END, reset=CASE WHEN reset<?3 THEN ?2 ELSE reset END RETURNING n", k, now() + secs, now()).first();
  if (r.n > max) no("Too many tries. Wait a few minutes and try again.", 429);
}
async function conf(q) { const { results } = await q("SELECT k,v FROM settings").all(); return { ...DEF, ...Object.fromEntries(results.map(r => [r.k, r.v])) }; }
async function session(q, id) {
  const t = rnd(32);
  await q("INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)", await sha(t), id, now() + 30 * DAY).run();
  return { "set-cookie": cookie(t, 30 * DAY) };
}
async function me(q, u) {
  const [chans, set, pay, own, wk] = await Promise.all([q("SELECT * FROM channels WHERE hidden=1 OR top=1").all(), conf(q),
    q("SELECT ref,status FROM payments WHERE user_id=? ORDER BY id DESC LIMIT 1", u.id).first(), q("SELECT 1 FROM users WHERE role='owner'").first(), q("SELECT COALESCE(SUM(secs),0) s FROM views WHERE user_id=? AND day>?", u.id, today() - 7).first()]);
  return { week: wk.s, user: { id: u.id, name: u.name, email: u.email, role: u.role, until: u.sup_until, supporter: isSup(u), plan: u.plan, must: !!u.must_change, prefs: JSON.parse(u.prefs), pay },
    hidden: chans.results.filter(c => c.hidden).map(c => c.id), top: chans.results.filter(c => c.top).map(c => c.id), noOwner: !own,
    offer: { price: +set.price, days: +set.days, trial: +set.trial }, freeFavs: FREE_FAVS, now: now() };
}
const mail = v => { v = String(v || "").trim().toLowerCase(); return /^[^\s@<>"']{1,64}@[^\s@<>"']+\.[^\s@<>"']{2,}$/.test(v) && v.length < 120 ? v : no("Enter a valid email address."); };

const open = {
  async "GET /boot"({ req, q }) {
    const u = await who(req, q);
    if (!u) return json({ user: null, offer: { trial: +(await conf(q)).trial } });
    if (u.seen < now() - 300) await q("UPDATE users SET seen=? WHERE id=?", now(), u.id).run();
    return json(await me(q, u));
  },
  async "POST /signup"({ q, b, ip }) {
    await limit(q, "new:" + ip, 20, 3600);
    const email = mail(b.email), name = String(b.name || "").replace(/\s+/g, " ").trim();
    if (name.length < 2 || name.length > 40) no("Use a display name of 2 to 40 characters.");
    if (!isKey(b.key)) no("Choose a password with at least 8 characters.");
    if (b.agree !== true) no("Tick the box about watch time to continue.");
    if (await q("SELECT 1 FROM users WHERE email=?", email).first()) no("This email can't be used for a new account. Try signing in, or message an admin.", 409);
    const salt = rnd(16), trial = +(await conf(q)).trial;
    const u = await q("INSERT INTO users(email,name,salt,hash,created,seen,sup_until,plan) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING *",
      email, name, salt, await lock(b.key, salt), now(), now(), trial ? now() + trial * DAY : 0, trial ? "trial" : "").first();
    if (!u) no("This email can't be used for a new account. Try signing in, or message an admin.", 409);
    return json(await me(q, u), 200, await session(q, u.id));
  },
  async "POST /login"({ q, b, ip }) {
    const email = mail(b.email);
    await limit(q, "ip:" + ip, 60, 900); await limit(q, "in:" + ip + ":" + email, 8, 900); await limit(q, "all:" + email, 40, 900);
    const u = await q("SELECT * FROM users WHERE email=?", email).first(), h = await lock(isKey(b.key) ? b.key : "x", u?.salt || "none");
    if (!u || !same(h, u.hash)) no("Wrong email or password.", 401);
    if (u.status != "active") no("Your access to NODE TV has been removed. Contact an admin if you think this is a mistake.", 403);
    await q("UPDATE users SET seen=? WHERE id=?", now(), u.id).run();
    return json(await me(q, u), 200, await session(q, u.id));
  },
  async "POST /logout"({ req, q }) {
    const u = await who(req, q);
    if (u) await q("DELETE FROM sessions WHERE hash=?", u.sid).run();
    return json({ ok: true }, 200, { "set-cookie": cookie("", 0) });
  }
};

const user = {
  async "POST /password"({ q, b, u }) {
    await limit(q, "pw:" + u.id, 10, 900);
    if (!isKey(b.old) || !isKey(b.key) || !same(await lock(b.old, u.salt), u.hash)) no("The current password is wrong.");
    if (b.old == b.key) no("Choose a different password.");
    const salt = rnd(16);
    await q("UPDATE users SET salt=?,hash=?,must_change=0 WHERE id=?", salt, await lock(b.key, salt), u.id).run();
    await q("DELETE FROM sessions WHERE user_id=? AND hash<>?", u.id, u.sid).run();
  },
  async "POST /owner"({ q, b, u, env }) {
    await limit(q, "own:" + u.id, 5, 3600); await limit(q, "own", 20, 3600);
    if (!env.SETUP_CODE || env.SETUP_CODE.length < 12) no("SETUP_CODE is missing or shorter than 12 characters.");
    if (!same(await sha(String(b.code || "").trim()), await sha(env.SETUP_CODE.trim()))) no("That setup code is wrong.");
    if (await q("SELECT 1 FROM users WHERE role='owner'").first()) no("This site already has an owner.");
    await q("UPDATE users SET role='owner',sup_until=-1,plan='gift' WHERE id=?", u.id).run();
  },
  async "POST /prefs"({ q, b, u }) {
    const s = v => typeof v == "string" ? v.slice(0, 80) : "", old = JSON.parse(u.prefs).fav || [];
    const fav = Array.isArray(b.fav) ? [...new Set(b.fav.filter(isChan))].slice(0, 500) : [];
    if (!isSup(u) && fav.length > FREE_FAVS && fav.length > old.length) no(`Free accounts can save ${FREE_FAVS} favorites. Supporters can save more.`);
    await q("UPDATE users SET prefs=? WHERE id=?", JSON.stringify({ fav, id: s(b.id), vol: int(b.vol, 0, 10) ?? 6, country: s(b.country), cat: s(b.cat), room: s(b.room), set: s(b.set), pic: s(b.pic) }), u.id).run();
  },
  // The player calls this about once a minute while video is really playing.
  async "POST /ping"({ q, b, u }) {
    if (!isChan(b.c)) no("Bad channel.");
    const t = now(), d = today(), s = int(Math.round(b.s), 0, 120) ?? 0;
    if (int(b.v, 1, 1e15)) {
      const r = await q("UPDATE views SET secs=secs+MIN(?1, MAX(0, ?2-last+3)), last=?2 WHERE id=?3 AND user_id=?4 AND channel=?5 AND day=?6 AND last>?2-600 RETURNING id", s, t, b.v, u.id, b.c, d).first();
      if (r) return { v: r.id };
    }
    await limit(q, "view:" + u.id, 300, 3600);
    return { v: (await q("INSERT INTO views(user_id,channel,day,started,last,secs) VALUES(?,?,?,?,?,0) RETURNING id", u.id, b.c, d, t, t).first()).id };
  },
  async "POST /report"({ q, b, u }) {
    if (!isChan(b.c) || !REASONS.includes(b.why)) no("Pick what is wrong.");
    await limit(q, "rep:" + u.id, 20, 3600);
    await q("INSERT INTO reports(channel,why,user_id,created) VALUES(?1,?2,?3,?4) ON CONFLICT(channel,user_id) DO UPDATE SET why=?2,created=?4", b.c, b.why, u.id, now()).run();
  },
  async "GET /plan"({ q }) { const s = await conf(q); return { price: +s.price, days: +s.days, note: s.note, qr: s.qr }; },
  async "POST /pay"({ q, b, u }) {
    const ref = String(b.ref || "").toUpperCase().replace(/[\s-]/g, "");
    if (!/^[A-Z0-9]{6,40}$/.test(ref)) no("Enter the reference number from your receipt.");
    await limit(q, "pay:" + u.id, 10, 3600);
    const s = await conf(q);
    if (!s.qr) no("Payments are not open yet.");
    if (await q("SELECT 1 FROM payments WHERE user_id=? AND status='pending'", u.id).first()) no("You already have a payment waiting for approval.");
    const r = await q("INSERT INTO payments(user_id,ref,amount,days,created) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING id", u.id, ref, +s.price, +s.days, now()).first();
    if (!r) no("That reference number was already used.");
  }
};

const PUB = "u.id,u.name,u.email,u.role,u.status,u.created,u.seen,u.sup_until AS until,u.plan";
const addTime = "CASE WHEN sup_until=-1 THEN -1 ELSE MAX(sup_until, ?1)+?2 END";
const admin = {
  async "GET /a/overview"({ q, u }) {
    const d = today(), [live, users, days, top, reps, pays, nw] = await Promise.all([
      q("SELECT u.id,u.name,v.channel,v.secs FROM views v JOIN users u ON u.id=v.user_id WHERE v.day>=? AND v.last>? GROUP BY u.id HAVING v.last=MAX(v.last) ORDER BY v.secs DESC LIMIT 100", d - 1, now() - 130).all(),
      q("SELECT COUNT(*) n, SUM(sup_until=-1 OR sup_until>?) s FROM users", now()).first(),
      q("SELECT day,SUM(secs) s FROM views WHERE day>? GROUP BY day", d - 7).all(),
      q("SELECT channel,SUM(secs) s FROM views WHERE day>? GROUP BY channel ORDER BY s DESC LIMIT 8", d - 7).all(),
      q("SELECT COUNT(*) n FROM reports").first(), q("SELECT COUNT(*) n FROM payments WHERE status='pending'").first(), q("SELECT COUNT(*) n FROM users WHERE created>?", now() - 7 * DAY).first()]);
    return { today: d, live: live.results, users: users.n, supporters: users.s || 0, fresh: nw.n, days: days.results, top: top.results, reports: reps.n, payments: u.role == "owner" ? pays.n : 0 };
  },
  async "GET /a/users"({ q, url }) {
    const s = "%" + (url.searchParams.get("q") || "").trim().toLowerCase().replace(/[%_\\]/g, "\\$&") + "%", f = url.searchParams.get("f") || "";
    const w = { blocked: "AND u.status='blocked'", supporter: `AND (u.sup_until=-1 OR u.sup_until>${now()})`, admin: "AND u.role<>'viewer'" }[f] || "";
    return { users: (await q(`SELECT ${PUB},COALESCE((SELECT SUM(secs) FROM views v WHERE v.user_id=u.id AND v.day>?1),0) secs FROM users u WHERE (LOWER(u.name) LIKE ?2 ESCAPE '\\' OR u.email LIKE ?2 ESCAPE '\\') ${w} ORDER BY u.seen DESC LIMIT 200`, today() - 7, s).all()).results };
  },
  async "GET /a/user"({ q, url }) {
    const id = int(url.searchParams.get("id"), 1, 1e15), u = await q(`SELECT ${PUB} FROM users u WHERE u.id=?`, id).first() || no("That user no longer exists.", 404), d = today();
    const [days, chans, views] = await Promise.all([q("SELECT day,SUM(secs) s FROM views WHERE user_id=? AND day>? GROUP BY day", id, d - 7).all(),
      q("SELECT channel,SUM(secs) s FROM views WHERE user_id=? GROUP BY channel ORDER BY s DESC LIMIT 15", id).all(),
      q("SELECT channel,started,secs FROM views WHERE user_id=? ORDER BY id DESC LIMIT 60", id).all()]);
    return { user: u, today: d, days: days.results, chans: chans.results, views: views.results, total: (await q("SELECT COALESCE(SUM(secs),0) s FROM views WHERE user_id=?", id).first()).s };
  },
  async "POST /a/user"({ q, b, u }) {
    const t = await q("SELECT * FROM users WHERE id=?", int(b.id, 1, 1e15)).first() || no("That user no longer exists.", 404), out = () => q("DELETE FROM sessions WHERE user_id=?", t.id);
    const time = b.do == "days" || b.do == "forever" || b.do == "notime";
    if (t.role == "owner") no("The owner account can't be changed here.", 403);
    if (t.role == "admin" && u.role != "owner") no("Only the owner can change an admin.", 403);
    if (time) {
      if (b.do == "forever") await q("UPDATE users SET sup_until=-1,plan='gift' WHERE id=?", t.id).run();
      else if (b.do == "notime") await q("UPDATE users SET sup_until=0 WHERE id=?", t.id).run();
      else { if (!GRANTS.includes(b.days)) no("Pick a number of days."); await q(`UPDATE users SET sup_until=${addTime},plan='gift' WHERE id=?3`, now(), b.days * DAY, t.id).run(); }
    } else if (b.do == "block") { await q("UPDATE users SET status='blocked' WHERE id=?", t.id).run(); await out().run(); }
    else if (b.do == "restore") await q("UPDATE users SET status='active' WHERE id=?", t.id).run();
    else if (b.do == "reset") {
      if (!isKey(b.key)) no("Bad request.");
      const salt = rnd(16);
      await q("UPDATE users SET salt=?,hash=?,must_change=1 WHERE id=?", salt, await lock(b.key, salt), t.id).run(); await out().run();
    } else if (b.do == "delete") await dropUser(q, t.id);
    else if (b.do == "admin" || b.do == "viewer") {
      if (u.role != "owner") no("Only the owner can make or remove admins.", 403);
      await q("UPDATE users SET role=? WHERE id=?", b.do, t.id).run();
    } else no("Bad request.");
  },
  async "GET /a/reports"({ q }) { return { reports: (await q("SELECT r.channel,r.why,r.created,r.id,u.name FROM reports r JOIN users u ON u.id=r.user_id ORDER BY r.id DESC LIMIT 200").all()).results }; },
  async "POST /a/report"({ q, b }) {
    const r = await q("SELECT channel FROM reports WHERE id=?", int(b.id, 1, 1e15)).first();
    if (!r) return;
    if (b.hide) { await q("INSERT INTO channels(id,hidden) VALUES(?,1) ON CONFLICT(id) DO UPDATE SET hidden=1", r.channel).run(); await q("DELETE FROM reports WHERE channel=?", r.channel).run(); }
    else await q("DELETE FROM reports WHERE id=?", b.id).run();
  },
  async "POST /a/channel"({ q, b }) {
    if (!isChan(b.id)) no("Bad channel.");
    await q("INSERT INTO channels(id,hidden,top) VALUES(?1,?2,?3) ON CONFLICT(id) DO UPDATE SET hidden=?2,top=?3", b.id, b.hidden ? 1 : 0, b.top ? 1 : 0).run();
  }
};
async function dropUser(q, id) {
  for (const t of ["sessions", "views", "reports"]) await q(`DELETE FROM ${t} WHERE user_id=?`, id).run();
  await q("UPDATE payments SET user_id=-id,status=CASE status WHEN 'pending' THEN 'rejected' ELSE status END WHERE user_id=?", id).run();
  await q("DELETE FROM users WHERE id=?", id).run();
}
const owner = {
  async "GET /a/payments"({ q }) { return { payments: (await q("SELECT p.*,COALESCE(u.name,'Deleted user') name,COALESCE(u.email,'') email FROM payments p LEFT JOIN users u ON u.id=p.user_id ORDER BY p.status='pending' DESC, p.id DESC LIMIT 200").all()).results }; },
  async "POST /a/payment"({ q, b, env }) {
    const p = await q("UPDATE payments SET status=?,decided=? WHERE id=? AND status='pending' RETURNING *", b.ok ? "approved" : "rejected", now(), int(b.id, 1, 1e15)).first() || no("That payment was already handled.");
    if (b.ok) await q(`UPDATE users SET sup_until=${addTime},plan='paid' WHERE id=?3`, now(), p.days * DAY, p.user_id).run();
  },
  async "GET /a/settings"({ q }) { return conf(q); },
  async "POST /a/settings"({ q, b }) {
    const set = { trial: int(b.trial, 0, 60) ?? no("The trial can be 0 to 60 days."), price: int(b.price, 1, 10000) ?? no("Enter a price in whole pesos."), days: int(b.days, 1, 366) ?? no("Days per payment can be 1 to 366."), note: String(b.note || "").slice(0, 300) };
    if (b.qr !== undefined) { if (b.qr !== "" && !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(b.qr)) no("Upload the QR as an image."); set.qr = b.qr; }
    for (const [k, v] of Object.entries(set)) await q("INSERT INTO settings(k,v) VALUES(?1,?2) ON CONFLICT(k) DO UPDATE SET v=?2", k, String(v)).run();
  }
};
