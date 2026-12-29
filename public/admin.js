"use strict";
const $ = (id) => document.getElementById(id);
const sagen = (t) => { $("meldung2").textContent = t; };
let ctx, quelle;

async function api(weg, method = "GET", body) {
  let a;
  try { a = await fetch(`/api/${weg}`, { method, headers: { "x-sichael": "ja" }, body: body && JSON.stringify(body) }); }
  catch { throw new Error("Keine Verbindung."); }
  if (a.headers.get("content-type") === "audio/wav") return a.arrayBuffer();
  const d = await a.json().catch(() => ({ fehler: "Der Server antwortet komisch." }));
  if (!a.ok) { if (a.status === 401 && weg !== "login") zeigen(false); throw new Error(d.fehler); }
  return d;
}
function zeigen(drin) { $("login").hidden = drin; $("drin").hidden = !drin; }

async function anhoeren(wo, id) {
  try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch {} // sonst stumm bei iPhones mit Stummschalter
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  ctx.resume();
  const daten = await api(`admin/${wo}/${id}`);
  const b = await new Promise((ja, nein) => ctx.decodeAudioData(daten, ja, nein));
  try { quelle?.stop(); } catch {}
  quelle = ctx.createBufferSource(); quelle.buffer = b; quelle.connect(ctx.destination); quelle.start();
}
function knopf(text, klasse, tun, name) {
  const k = document.createElement("button");
  k.textContent = text; k.className = klasse; if (name) k.setAttribute("aria-label", name);
  k.addEventListener("click", async () => { sagen(""); k.disabled = true; try { await tun(); } catch (e) { sagen(e.message); } k.disabled = false; });
  return k;
}
function zeile(wo, c) {
  const li = document.createElement("li"), t = document.createElement("span");
  const zeit = new Date(c.zeit).toLocaleString("de-DE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  t.textContent = `${zeit}, ${c.dauer.toLocaleString("de-DE", { maximumFractionDigits: 1 })} s`;
  li.append(knopf("▶", "", () => anhoeren(wo, c.id), "Anhören"), t);
  if (wo === "wartet") li.append(knopf("ja", "ja", async () => { await api(`admin/wartet/${c.id}`, "POST"); await laden(); }, "Freigeben"));
  li.append(knopf(wo === "wartet" ? "nein" : "Löschen", "nein", async () => {
    if (wo === "online" && !confirm("Diesen Clip für alle löschen?")) return;
    await api(`admin/${wo}/${c.id}`, "DELETE"); await laden();
  }));
  return li;
}
async function laden() {
  const d = await api("admin/clips");
  for (const wo of ["wartet", "online"]) $(wo).replaceChildren(...d[wo].map((c) => zeile(wo, c)));
  $("wartetitel").textContent = d.wartet.length ? `Wartet auf dich (${d.wartet.length})` : "Nichts wartet auf dich";
  $("onlinetitel").textContent = d.online.length ? `Online (${d.online.length})` : "Noch nichts online";
  $("allenein").hidden = d.wartet.length < 2;
  zeigen(true);
}
$("login").addEventListener("submit", async (e) => {
  e.preventDefault(); sagen("");
  try { await api("login", "POST", { passwort: $("passwort").value }); $("passwort").value = ""; await laden(); } catch (f) { sagen(f.message); }
});
$("logout").addEventListener("click", async () => { try { await api("logout", "POST"); zeigen(false); } catch (e) { sagen(e.message); } });
$("allenein").addEventListener("click", async () => {
  if (!confirm("Wirklich alle wartenden Aufnahmen löschen?")) return;
  try { await api("admin/wartet", "DELETE"); await laden(); } catch (e) { sagen(e.message); }
});
(async () => { try { if ((await api("ich")).admin) await laden(); else zeigen(false); } catch (e) { zeigen(false); sagen(e.message); } })();
