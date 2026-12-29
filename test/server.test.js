import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";

const ordner = fs.mkdtempSync(path.join(os.tmpdir(), "sichael-"));
Object.assign(process.env, { PORT: "0", HOST: "127.0.0.1", DATA_DIR: ordner, ADMIN_PASSWORD: "GurkenToaster99" });
const { server } = await import("../server.js");
if (!server.listening) await once(server, "listening");
const B = `http://127.0.0.1:${server.address().port}`;
test.after(() => { server.close(); server.closeAllConnections(); fs.rmSync(ordner, { recursive: true }); });

const ruf = (weg, method = "GET", body, h = {}) => fetch(B + weg, { method, body, headers: { "x-sichael": "ja", ...h } });
function wav(sek = 1, f = 300, laut = 9000) {
  const n = Math.floor(24000 * sek), b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(24000, 24); b.writeUInt32LE(48000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i * f / 3819) * laut), 44 + i * 2);
  return b;
}
const login = async (ip = "9.9.9.9") => (await ruf("/api/login", "POST", '{"passwort":"GurkenToaster99"}', { "x-forwarded-for": ip })).headers.get("set-cookie").split(";")[0];

test("einreichen, warten, freigeben, löschen", async () => {
  assert.deepEqual(await (await ruf("/api/clips", "POST", wav())).json(), { status: "wartet" });
  assert.equal((await ruf("/api/clips", "POST", wav())).status, 409);
  assert.deepEqual(await (await ruf("/api/clips")).json(), []);
  const cookie = await login(), l = await (await ruf("/api/admin/clips", "GET", undefined, { cookie })).json();
  const id = l.wartet[0].id;
  assert.equal(l.wartet[0].dauer, 1);
  assert.equal((await ruf(`/clips/${id}.wav`)).status, 404, "wartende Clips sind nicht öffentlich");
  assert.equal((await ruf(`/api/admin/wartet/${id}`)).status, 401);
  assert.equal((await ruf(`/api/admin/wartet/${id}`, "POST")).status, 401);
  assert.equal((await ruf(`/api/admin/wartet/${id}`, "POST", undefined, { cookie })).status, 200);
  assert.deepEqual(await (await ruf("/api/clips")).json(), [id]);
  assert.equal((await (await ruf(`/clips/${id}.wav`)).arrayBuffer()).byteLength, wav().length);
  assert.equal((await ruf(`/api/admin/online/${id}`, "DELETE")).status, 401);
  assert.equal((await ruf(`/api/admin/online/${id}`, "DELETE", undefined, { cookie })).status, 200);
  assert.deepEqual(await (await ruf("/api/clips")).json(), []);
});
test("Admin-Aufnahmen gehen sofort online", async () => {
  const cookie = await login();
  assert.deepEqual(await (await ruf("/api/clips", "POST", wav(1, 500), { cookie })).json(), { status: "online" });
});
test("nimmt nur saubere, kurze, hörbare Aufnahmen", async () => {
  const h = { "x-forwarded-for": "2.2.2.2" };
  assert.equal((await ruf("/api/clips", "POST", "<script>", h)).status, 400);
  assert.equal((await ruf("/api/clips", "POST", wav(9), h)).status, 413);
  assert.equal((await ruf("/api/clips", "POST", wav(.1), h)).status, 400);
  assert.equal((await ruf("/api/clips", "POST", wav(1, 300, 10), h)).status, 400);
  assert.equal((await fetch(`${B}/api/clips`, { method: "POST", body: wav(1, 700) })).status, 403, "ohne eigenen Header");
});
test("Tageslimit lässt sich nicht mit gefälschter Adresse umgehen", async () => {
  let s;
  for (let i = 0; i < 61; i++) s = (await ruf("/api/clips", "POST", "x", { "x-forwarded-for": `1.1.1.${i}, 3.3.3.3` })).status;
  assert.equal(s, 429);
});
test("Login: falsches Passwort, Bremse, gefälschtes Cookie", async () => {
  const h = { "x-forwarded-for": "4.4.4.4" };
  const s = await Promise.all(Array.from({ length: 12 }, () => ruf("/api/login", "POST", '{"passwort":"falsch"}', h).then((r) => r.status)));
  assert.equal(s.filter((x) => x === 401).length, 10);
  assert.equal(s.filter((x) => x === 429).length, 2);
  const cookie = `sichael=${Date.now() + 1e6}.${"a".repeat(64)}`;
  assert.equal((await ruf("/api/admin/clips", "GET", undefined, { cookie })).status, 401);
});
test("keine fremden Pfade", async () => {
  for (const p of ["/server.js", "/..%2fserver.js", "/clips/..%2f..%2fx.wav", "/.env"]) assert.equal((await ruf(p)).status, 404);
  assert.equal((await ruf("/admin")).status, 200);
});
