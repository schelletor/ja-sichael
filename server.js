import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { gzipSync } from "node:zlib";

const E = process.env;
const HOST = E.HOST || "127.0.0.1", PORT = Number(E.PORT ?? 8080), DATEN = E.DATA_DIR || "./data";
const PASSWORT = E.ADMIN_PASSWORD || "";
const ADMIN_AN = PASSWORT.length >= 12;
const RATE = 24000, MAX_SEK = 8, MAX_BYTES = 44 + RATE * 2 * MAX_SEK;
const MAX_WARTET = 300, MAX_ONLINE = 400, PRO_TAG = 60, AUSWAHL = 50;
const TAG = 864e5, LOGIN_DAUER = 30 * TAG;

// Der Ordner ist der ganze Zustand: Freigeben heißt verschieben, Ablehnen heißt löschen
const ORDNER = { wartet: path.join(DATEN, "wartet"), online: path.join(DATEN, "online") };
for (const o of Object.values(ORDNER)) fs.mkdirSync(o, { recursive: true });
const NAME = /^[0-9a-z]{6,12}-[0-9a-f]{20}$/;
const liste = (wo) => fs.readdirSync(ORDNER[wo]).filter((f) => f.endsWith(".wav") && NAME.test(f.slice(0, -4))).map((f) => f.slice(0, -4)).sort();
const datei = (wo, id) => path.join(ORDNER[wo], `${id}.wav`);

/* ---- Feste Dateien: einmal in den Speicher, danach gibt es keine Pfade von außen mehr ---- */
const TYPEN = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".mp3": "audio/mpeg" };
const statisch = new Map(), WURZEL = path.join(import.meta.dirname, "public");
for (const f of fs.readdirSync(WURZEL, { recursive: true })) {
  const voll = path.join(WURZEL, f), endung = path.extname(f);
  if (!fs.statSync(voll).isFile() || !TYPEN[endung]) continue;
  const inhalt = fs.readFileSync(voll);
  statisch.set("/" + f.split(path.sep).join("/"), { inhalt, typ: TYPEN[endung],
    gz: /html|css|js|json|svg/.test(endung) ? gzipSync(inhalt) : null, etag: `"${createHash("sha1").update(inhalt).digest("hex")}"` });
}
statisch.set("/", statisch.get("/index.html"));
statisch.set("/admin", statisch.get("/admin.html"));

const KOPF = {
  "Content-Security-Policy": "default-src 'self'; media-src 'self' blob:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "Permissions-Policy": "microphone=(self), camera=(), geolocation=()",
  "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer",
};
const json = (res, status, daten, kopf = {}) => {
  res.writeHead(status, { ...KOPF, "Content-Type": "application/json", "Cache-Control": "no-store", ...kopf });
  res.end(JSON.stringify(daten));
};
class Fehler extends Error { constructor(status, text) { super(text); this.status = status; } }

/* ---- Anmeldung ---- */
const hash = (s) => createHash("sha256").update(s).digest();
const SCHLUESSEL = hash(`ja-sichael:${PASSWORT}`); // Neues Passwort macht alte Logins ungültig
const gleich = (a, b) => timingSafeEqual(hash(a), hash(b));
const signatur = (ende) => createHmac("sha256", SCHLUESSEL).update(String(ende)).digest("hex");
function istAdmin(req) {
  const [, ende, sig] = /(?:^|;\s*)sichael=(\d+)\.([0-9a-f]{64})(?:;|$)/.exec(req.headers.cookie || "") || [];
  return ADMIN_AN && !!sig && Number(ende) > Date.now() && gleich(sig, signatur(ende));
}
const keks = (wert, sek) => ({ "Set-Cookie": `sichael=${wert}; Path=/; Max-Age=${sek}; HttpOnly; Secure; SameSite=Strict` });

/* ---- Bremse pro Anschluss, nur im Arbeitsspeicher ---- */
const zaehler = new Map();
function versuche(req, art, fenster) {
  // Den letzten Eintrag hat der Webserver davor gesetzt, alles links davon kann gefälscht sein
  const ip = (req.headers["x-forwarded-for"] || "").split(",").pop().trim() || req.socket.remoteAddress;
  const k = `${art} ${ip}`, zeiten = (zaehler.get(k)?.zeiten || []).filter((t) => t > Date.now() - fenster);
  zaehler.set(k, { zeiten, fenster });
  return zeiten;
}
setInterval(() => {
  for (const [k, z] of zaehler) if (!z.zeiten.some((t) => t > Date.now() - z.fenster)) zaehler.delete(k);
}, 36e5).unref();

function koerper(req, max) {
  return new Promise((ja, nein) => {
    const teile = [];
    let n = 0;
    req.on("data", (d) => {
      if ((n += d.length) > max) { nein(new Fehler(413, "Zu lang, sichael.")); req.removeAllListeners("data"); req.resume(); } else teile.push(d);
    });
    req.on("end", () => ja(Buffer.concat(teile)));
    req.on("error", nein);
  });
}

// Nimmt nur genau das Format der App an und schreibt den Kopf neu, so bleibt nichts Fremdes in der Datei
function saubereWav(b) {
  const ok = b.length > 44 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 16) === "WAVEfmt " && b.readUInt32LE(16) === 16
    && b.readUInt16LE(20) === 1 && b.readUInt16LE(22) === 1 && b.readUInt32LE(24) === RATE && b.readUInt16LE(34) === 16
    && b.toString("latin1", 36, 40) === "data" && b.readUInt32LE(40) === b.length - 44 && b.length % 2 === 0;
  if (!ok) throw new Fehler(400, "Das ist keine Aufnahme aus der App.");
  const n = (b.length - 44) / 2;
  if (n < RATE * .2) throw new Fehler(400, "Zu kurz, sichael.");
  let spitze = 0;
  for (let i = 44; i < b.length; i += 2) spitze = Math.max(spitze, Math.abs(b.readInt16LE(i)));
  if (spitze < 500) throw new Fehler(400, "Da ist nichts zu hören.");
  const k = Buffer.alloc(44);
  k.write("RIFF", 0); k.writeUInt32LE(b.length - 8, 4); k.write("WAVEfmt ", 8); k.writeUInt32LE(16, 16); k.writeUInt16LE(1, 20); k.writeUInt16LE(1, 22);
  k.writeUInt32LE(RATE, 24); k.writeUInt32LE(RATE * 2, 28); k.writeUInt16LE(2, 32); k.writeUInt16LE(16, 34); k.write("data", 36); k.writeUInt32LE(b.length - 44, 40);
  return Buffer.concat([k, b.subarray(44)]);
}
function sendeClip(res, wo, id) {
  let inhalt;
  try { inhalt = fs.readFileSync(datei(wo, id)); } catch { throw new Fehler(404, "Weg."); }
  res.writeHead(200, { ...KOPF, "Content-Type": "audio/wav", "Cache-Control": wo === "online" ? "public, max-age=3600" : "no-store" });
  res.end(inhalt);
}

async function api(req, res, weg) {
  const admin = istAdmin(req), m = req.method;
  // Eigener Header: Den können fremde Seiten nicht heimlich mitschicken
  if (m !== "GET" && req.headers["x-sichael"] !== "ja") throw new Fehler(403, "Nein, sichael.");

  if (m === "GET" && weg === "/api/ich") return json(res, 200, { admin, einreichen: ADMIN_AN, wartet: admin ? liste("wartet").length : undefined });
  if (m === "GET" && weg === "/api/clips") {
    const alle = liste("online");
    for (let i = alle.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [alle[i], alle[j]] = [alle[j], alle[i]]; }
    return json(res, 200, alle.slice(0, AUSWAHL));
  }
  if (m === "POST" && weg === "/api/clips") {
    if (!ADMIN_AN) throw new Fehler(503, "Einreichen ist gerade aus.");
    const zeiten = versuche(req, "clip", TAG);
    if (!admin && zeiten.length >= PRO_TAG) throw new Fehler(429, "Genug für heute, sichael.");
    zeiten.push(Date.now());
    const wav = saubereWav(await koerper(req, MAX_BYTES)), wo = admin ? "online" : "wartet";
    const marke = createHash("sha256").update(wav).digest("hex").slice(0, 20);
    if (liste("online").some((id) => id.endsWith(marke))) throw new Fehler(409, "Ist schon online.");
    const schonDa = liste("wartet").find((id) => id.endsWith(marke));
    if (schonDa && !admin) throw new Fehler(409, "Ist schon eingereicht.");
    if (liste(wo).length >= (admin ? MAX_ONLINE : MAX_WARTET)) throw new Fehler(507, "Alles voll, sichael.");
    if (schonDa) fs.renameSync(datei("wartet", schonDa), datei("online", schonDa));
    else fs.writeFileSync(datei(wo, `${Date.now().toString(36)}-${marke}`), wav);
    return json(res, 201, { status: wo });
  }
  if (m === "POST" && weg === "/api/login") {
    if (!ADMIN_AN) throw new Fehler(503, "Admin ist aus: ADMIN_PASSWORD fehlt oder hat weniger als 12 Zeichen.");
    const fehl = versuche(req, "login", 9e5);
    if (fehl.length >= 10) throw new Fehler(429, "Zu viele Versuche. Warte 15 Minuten.");
    fehl.push(Date.now()); // vor dem Warten zählen, sonst hilft gleichzeitiges Raten
    let p;
    try { p = JSON.parse(await koerper(req, 1000)).passwort; } catch { throw new Fehler(400, "Kaputte Anfrage."); }
    if (typeof p !== "string" || !gleich(p, PASSWORT)) throw new Fehler(401, "Nein, sichael.");
    fehl.length = 0;
    const ende = Date.now() + LOGIN_DAUER;
    return json(res, 200, { ok: true }, keks(`${ende}.${signatur(ende)}`, LOGIN_DAUER / 1000));
  }
  if (m === "POST" && weg === "/api/logout") return json(res, 200, { ok: true }, keks("", 0));

  if (weg.startsWith("/api/admin/")) {
    if (!admin) throw new Fehler(401, "Erst einloggen.");
    if (m === "GET" && weg === "/api/admin/clips") {
      const info = (wo) => liste(wo).map((id) => ({ id, zeit: parseInt(id.split("-")[0], 36), dauer: (fs.statSync(datei(wo, id)).size - 44) / 2 / RATE }));
      return json(res, 200, { wartet: info("wartet"), online: info("online").reverse() });
    }
    if (m === "DELETE" && weg === "/api/admin/wartet") { for (const id of liste("wartet")) fs.rmSync(datei("wartet", id), { force: true }); return json(res, 200, { ok: true }); }
    const [, wo, id] = /^\/api\/admin\/(wartet|online)\/([^/]+)$/.exec(weg) || [];
    if (id && NAME.test(id)) {
      if (m === "GET") return sendeClip(res, wo, id);
      if (!fs.existsSync(datei(wo, id))) throw new Fehler(404, "Schon weg.");
      if (m === "DELETE") { fs.rmSync(datei(wo, id)); return json(res, 200, { ok: true }); }
      if (m === "POST" && wo === "wartet") {
        if (liste("online").length >= MAX_ONLINE) throw new Fehler(507, "Online ist voll. Lösch erst ein paar.");
        fs.renameSync(datei("wartet", id), datei("online", id));
        return json(res, 200, { ok: true });
      }
    }
  }
  throw new Fehler(404, "Gibt es nicht.");
}

export const server = http.createServer(async (req, res) => {
  try {
    const weg = req.url.split("?")[0];
    if (weg.startsWith("/api/")) return await api(req, res, weg);
    if (req.method !== "GET" && req.method !== "HEAD") throw new Fehler(405, "Nein, sichael.");
    const clip = /^\/clips\/([^/]+)\.wav$/.exec(weg);
    if (clip && NAME.test(clip[1])) return sendeClip(res, "online", clip[1]);
    const s = statisch.get(weg);
    if (!s) throw new Fehler(404, "Gibt es nicht, sichael.");
    // Immer kurz nachfragen, damit Updates sofort ankommen
    const kopf = { ...KOPF, "Content-Type": s.typ, "Cache-Control": "no-cache", ETag: s.etag, Vary: "Accept-Encoding" };
    if (req.headers["if-none-match"] === s.etag) return res.writeHead(304, kopf).end();
    const gz = s.gz && /\bgzip\b/.test(req.headers["accept-encoding"] || "");
    if (gz) kopf["Content-Encoding"] = "gzip";
    const inhalt = gz ? s.gz : s.inhalt;
    res.writeHead(200, { ...kopf, "Content-Length": inhalt.length });
    res.end(req.method === "HEAD" ? undefined : inhalt);
  } catch (e) {
    if (!(e instanceof Fehler)) console.error(e);
    if (!res.headersSent) json(res, e.status || 500, { fehler: e.status ? e.message : "Kaputt, sichael." });
    else res.destroy();
  }
});
server.requestTimeout = 60000;
server.listen(PORT, HOST, () => console.log(`ja, sichael! läuft auf ${HOST}:${server.address().port}. ${ADMIN_AN ? "Admin ist an." : "Admin und Einreichen sind AUS: ADMIN_PASSWORD in der .env braucht mindestens 12 Zeichen."}`));
