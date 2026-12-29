"use strict";
const $ = (id) => document.getElementById(id);
const zufall = (a, b) => a + Math.random() * (b - a);
const wahl = (liste) => liste[Math.floor(Math.random() * liste.length)];
const ruhig = matchMedia("(prefers-reduced-motion: reduce)");
const buehne = $("buehne");

const SCHRIFTEN = ["bowlby-one", "bungee-shade", "climate-crisis", "comic-neue", "creepster", "monoton", "pacifico",
  "rubik-glitch", "rubik-wet-paint", "shrikhand", "special-elite", "unifrakturcook"];
const GRUND = ["#ffe600", "#ff8ad4", "#00c2ff", "#7cf29a", "#ff7a1a", "#b79cff", "#f4f1e8", "#ff5c5c"];
const FARBEN = ["#111111", "#ffffff", "#ff2e63", "#0b3bff", "#ffe600", "#00a651", "#7a00ff", "#ff7a1a", "#00e5ff", "#7a1f00"];
const TEXTE = ["ja, sichael!", "ja, sichael!", "ja, sichael!", "JA, SICHAEL!", "ja sichael", "ja, sichael?", "jaaaa, sichael!",
  "ja, siiiichael!", "ja, sichaeeeel", "ja. sichael.", "ja, ja, ja, sichael!", "jA, sIcHaEl!", "ja, s i c h a e l", "ja, sichael…", "JAAAA, SICHAEL!!!"];
const FORMEN = ["", "", "", "klotz", "klotz", "umriss", "kasten", "pille", "kreis", "stern", "schraeg", "blase", "blase", "nachricht", "nachricht"];
// name: Regler-Text, pause: ms zwischen zwei Sichaels, menge: höchstens gleichzeitig im Bild
const STUFEN = [
  { name: "ja.", pause: 3200, menge: 5 },
  { name: "ja, sichael.", pause: 1700, menge: 9 },
  { name: "ja, sichael!", pause: 850, menge: 18 },
  { name: "JA, SICHAEL!!", pause: 380, menge: 34 },
  { name: "JAAAAA SICHAEEEEEL!!!!", pause: 140, menge: 60 },
];
let stufe = 2, pausiert = false, laeuft = false, grund = GRUND[0], gesagt = 0, uhr = 0;
try { gesagt = Number(localStorage.getItem("gesagt")) || 0; } catch {}

/* ---- Aussehen ---- */
function helligkeit(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
  return .2126 * r + .7152 * g + .0722 * b;
}
const kontrast = (a, b) => { const x = helligkeit(a), y = helligkeit(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const passendZu = (f, min) => wahl(FARBEN.filter((x) => kontrast(x, f) >= min));

function bauen(text, groesse) {
  const el = document.createElement("div"), form = wahl(FORMEN);
  el.className = `sichael ${form}`;
  el.style.fontFamily = `"${wahl(SCHRIFTEN)}", sans-serif`;
  el.style.fontSize = `${groesse}px`;
  if (["", "klotz", "umriss"].includes(form)) {
    const schrift = passendZu(grund, 2.6);
    if (form !== "umriss") el.style.color = schrift;
    el.style.setProperty("--schrift", schrift);
    el.style.setProperty("--schatten", passendZu(schrift, 2.6));
  } else {
    const flaeche = wahl(FARBEN.filter((f) => f !== grund));
    el.style.background = flaeche;
    el.style.setProperty("--flaeche", flaeche);
    el.style.color = passendZu(flaeche, 4);
  }
  if (form === "nachricht") {
    const welle = document.createElement("b"), zeit = document.createElement("small");
    for (let i = 0; i < 22; i++) { const s = document.createElement("u"); s.style.height = `${zufall(.15, 1)}em`; welle.append(s); }
    zeit.textContent = `${Math.floor(zufall(1, 12))}:${String(Math.floor(zufall(0, 60))).padStart(2, "0")}`;
    el.append(document.createElement("i"), welle, zeit);
  } else {
    if (form === "kreis" || form === "stern" || Math.random() < .2) { text = text.replace(/([,.]) /, "$1\n"); el.classList.add("umbruch"); }
    el.textContent = text;
  }
  return el;
}

/* ---- Bewegung: jede liefert Keyframes für einen Weg um (x, y) ---- */
const lage = (x, y, r = 0, s = 1, sy = s) => `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${r}deg) scale(${s}, ${sy})`;
const BEWEGUNGEN = {
  plopp: (x, y, r) => [lage(x, y, r, 0), lage(x, y, r, 1.25), lage(x, y, r, .9), lage(x, y, r), lage(x, y, r), lage(x, y, r), lage(x, y, r, 0)],
  durchflug(x, y, r, b, h) {
    const l = Math.random() < .5, y2 = y + zufall(-.4, .4) * h, w = b * .9;
    return [lage(l ? -w : b + w, y, r), lage(b / 2, (y + y2) / 2, -r), lage(l ? b + w : -w, y2, r)];
  },
  kreisel: (x, y, r) => [lage(x, y, r - 720, 0), lage(x, y, r), lage(x, y, r + 20), lage(x, y, r + 900, 0)],
  hinfallen: (x, y, r, b, h) => [lage(x, -h * .3, r), lage(x, h * .72, -r), lage(x, h * .42, r), lage(x, h * .74, -r), lage(x, h * .66, r), lage(x, h * .76, r), lage(x, h * 1.5, r * 3)],
  wackeln: (x, y) => [lage(x, y, 0, 0), ...[14, -14, 14, -14, 14, -14, 10].map((g) => lage(x, y, g)), lage(x, y, 0, 0)],
  insGesicht: (x, y, r, b, h) => [lage(x, y, r, 0), lage((x + b / 2) / 2, (y + h / 2) / 2, r, 1), lage(b / 2, h / 2, -r, 7)],
  gummi: (x, y, r) => [lage(x, y, r, 0), lage(x, y, r, 2, .4), lage(x, y, r, .5, 1.9), lage(x, y, r, 1.5, .7), lage(x, y, r, .8, 1.3), lage(x, y, r), lage(x, y, r, 3, 0)],
  abheben: (x, y, r, b, h) => [lage(x, h * 1.3, r), lage(x + 40, h * .6, -r), lage(x - 40, h * .3, r), lage(x, -h * .3, -r)],
  irrlicht(x, y, r, b, h) {
    const k = [lage(x, y, r, 0)];
    for (let i = 0; i < 6; i++) k.push(lage(zufall(.1, .9) * b, zufall(.1, .85) * h, zufall(-40, 40), zufall(.6, 1.4)));
    return [...k, lage(x, y, r, 0)];
  },
};

function aufbauschen(el, dauer) { // Buchstabe für Buchstabe
  const text = el.textContent;
  el.textContent = "";
  [...text].forEach((z, i) => {
    const s = document.createElement("span");
    s.textContent = z;
    el.append(s);
    s.animate([{ transform: "none" }, { transform: `translateY(-.4em) rotate(${zufall(-25, 25)}deg)` }, { transform: "none" }],
      { duration: 600, delay: i * 60, iterations: Math.ceil(dauer / 600), easing: "ease-in-out" });
  });
}

/* ---- Ein Sichael ---- */
function sichael(o = {}) {
  const b = innerWidth, h = innerHeight, x = o.x ?? zufall(.08, .92) * b, y = o.y ?? zufall(.08, .8) * h;
  let stimme = null;
  if (laeuft && !pausiert && !o.stumm) stimme = Ton.sag({ seite: x / b * 2 - 1, ...o.ton });
  if (stimme) zaehlen();

  if (buehne.childElementCount >= STUFEN[4].menge) buehne.firstElementChild.remove();
  const gross = o.groesse ?? Math.min(b, h * 1.3) * (Math.random() < .15 ? zufall(.16, .24) : zufall(.045, .13));
  const el = bauen(o.text ?? wahl(TEXTE), gross);
  el.dataset.groesse = gross;
  buehne.append(el);
  // Tempo der Bewegung richtet sich nach der Stimme
  const dauer = Math.max(1300, (stimme ? stimme.dauer * 1000 : zufall(1500, 3500)) * zufall(1.1, 1.7));
  const r = zufall(-28, 28);
  if (ruhig.matches) {
    el.style.transform = lage(x, y, r / 4);
    el.animate([{ opacity: 0 }, { opacity: 1, offset: .2 }, { opacity: 1, offset: .8 }, { opacity: 0 }], { duration: dauer + 1000 }).onfinish = () => el.remove();
    return el;
  }
  const art = o.art ?? (o.x !== undefined ? wahl(["plopp", "wackeln", "gummi", "kreisel"]) : wahl(Object.keys(BEWEGUNGEN)));
  el.style.transform = lage(x, y, r);
  const bilder = BEWEGUNGEN[art](x, y, r, b, h).map((transform) => ({ transform }));
  if (art === "insGesicht") bilder.at(-1).opacity = 0;
  el.animate(bilder, { duration: art === "irrlicht" ? dauer * 1.8 : dauer, easing: art === "durchflug" ? "linear" : "ease-in-out", fill: "forwards" }).onfinish = () => el.remove();
  if (!el.classList.contains("nachricht") && !el.classList.contains("umbruch") && Math.random() < .25) aufbauschen(el, dauer);
  if (Math.random() < .12) farbe();
  return el;
}
let farbeZuletzt = 0;
function farbe() {
  // Nie schneller, sonst wird es beim Alarm ein Stroboskop
  if (performance.now() - farbeZuletzt < 900) return;
  farbeZuletzt = performance.now();
  grund = wahl(GRUND.filter((g) => g !== grund));
  document.body.style.backgroundColor = grund;
  document.querySelector("meta[name=theme-color]").content = grund;
}
function zaehlen() {
  gesagt++;
  $("zaehler").textContent = `${gesagt.toLocaleString("de-DE")} × ja, sichael`;
  try { localStorage.setItem("gesagt", gesagt); } catch {}
  if (gesagt % 100 === 0) melden(`${gesagt.toLocaleString("de-DE")} × ja, sichael. Stark.`);
}

// Treffer: das Wort zerspringt in Buchstaben, aus großen werden zwei kleine
function platzen(el) {
  const { left, top, width, height } = el.getBoundingClientRect(), g = Number(el.dataset.groesse), farbe = getComputedStyle(el).getPropertyValue("--flaeche") || el.style.color;
  const x = left + width / 2, y = top + height / 2;
  el.remove();
  for (const z of "sichael") {
    const s = document.createElement("div");
    s.className = "sichael"; s.textContent = z; s.style.pointerEvents = "none";
    s.style.cssText += `;font-family:"${wahl(SCHRIFTEN)}";font-size:${Math.max(24, g * .8)}px`;
    s.style.color = farbe || "#111";
    buehne.append(s);
    const w = zufall(0, 7), weit = zufall(120, 380);
    s.animate(ruhig.matches ? [{ transform: lage(x, y), opacity: 1 }, { transform: lage(x, y), opacity: 0 }]
      : [{ transform: lage(x, y) }, { transform: lage(x + Math.cos(w) * weit, y + Math.sin(w) * weit + 160, zufall(-500, 500), .2), opacity: 0 }],
      { duration: 800, easing: "cubic-bezier(.1,.7,.4,1)" }).onfinish = () => s.remove();
  }
  if (g > 40) for (const seite of [-1, 1]) sichael({ x: x + seite * 90, y: y + zufall(-50, 50), groesse: g * .55, ton: { hoehe: zufall(1.3, 2) } });
  else if (!pausiert) Ton.sag({ hoehe: 2.2, seite: x / innerWidth * 2 - 1 });
}

/* ---- Takt ---- */
function takt() {
  clearTimeout(uhr);
  const s = STUFEN[stufe];
  uhr = setTimeout(takt, s.pause * zufall(.5, 1.5) * (ruhig.matches ? 1.6 : 1));
  if (!pausiert && !document.hidden && buehne.childElementCount < s.menge) sichael();
}
function alarm() {
  if (rekorder) return;
  if (pausiert) ruhe(false);
  const n = ruhig.matches ? 12 : 36;
  for (let i = 0; i < n; i++) setTimeout(() => { if (!pausiert) sichael(i % 9 === 0 ? { art: "insGesicht" } : {}); }, i * 90);
  // Kanon: derselbe Moment, immer höher
  for (let i = 0; i < 8; i++) setTimeout(() => { if (!pausiert) Ton.sag({ hoehe: .6 * 1.19 ** i, effekt: "hall", laut: .8 }); }, 300 + i * 330);
}
function ruhe(an) {
  if (!an && rekorder) return; // während der Aufnahme bleibt es still
  pausiert = an;
  Ton.still(an);
  $("pause").setAttribute("aria-pressed", an);
  $("pause").textContent = an ? "Weiter" : "Ruhe";
  if (an) buehne.replaceChildren(); else takt();
}
let meldeUhr;
function melden(text, ms = 4000) {
  $("meldung").textContent = text;
  clearTimeout(meldeUhr);
  if (ms) meldeUhr = setTimeout(() => { $("meldung").textContent = ""; }, ms);
}

/* ---- Finger und Maus: links tief, rechts hoch, ziehen macht eine Spur ---- */
const finger = new Map();
const hoehe = (x) => 2 ** (x / innerWidth * 2.6 - 1.4);
buehne.addEventListener("pointerdown", (e) => {
  if (!laeuft) return;
  if (pausiert) ruhe(false);
  finger.set(e.pointerId, { x: e.clientX, y: e.clientY, zeit: performance.now() });
  const el = e.target.closest(".sichael");
  if (el) platzen(el);
  else sichael({ x: e.clientX, y: e.clientY, ton: { hoehe: hoehe(e.clientX) } });
});
buehne.addEventListener("pointermove", (e) => {
  const f = finger.get(e.pointerId);
  if (!f || Math.hypot(e.clientX - f.x, e.clientY - f.y) < 60 || performance.now() - f.zeit < 90) return;
  finger.set(e.pointerId, { x: e.clientX, y: e.clientY, zeit: performance.now() });
  sichael({ x: e.clientX, y: e.clientY, art: "plopp", groesse: zufall(26, 60), ton: { hoehe: hoehe(e.clientX), effekt: "ohne" } });
});
for (const typ of ["pointerup", "pointercancel"]) addEventListener(typ, (e) => finger.delete(e.pointerId));

/* ---- Tastatur ist ein Klavier: jede Taste eine andere Tonhöhe ---- */
const TASTEN = "yxcvbnmasdfghjklöäqwertzuiopü1234567890";
addEventListener("keydown", (e) => {
  if (!laeuft || $("kiste").open || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const i = TASTEN.indexOf(e.key.toLowerCase());
  if (i < 0 || pausiert) return;
  sichael({ x: (i + 1) / (TASTEN.length + 1) * innerWidth, y: zufall(.15, .7) * innerHeight, art: "plopp", ton: { hoehe: 2 ** ((i - 16) / 12), effekt: "ohne" } });
});

/* ---- Pult ---- */
$("stufe").addEventListener("input", (e) => { stufe = Number(e.target.value); $("stufenname").textContent = STUFEN[stufe].name; e.target.setAttribute("aria-valuetext", STUFEN[stufe].name); if (!pausiert) takt(); });
$("alarm").addEventListener("click", alarm);
$("pause").addEventListener("click", () => ruhe(!pausiert));

let ich = { admin: false, einreichen: false };
const eigeneZeigen = () => { const n = Ton.eigene.length; $("meine").hidden = !n; $("meine").textContent = `Meine Sichaels (${n})`; };
async function werBinIch() {
  try { ich = await (await fetch("api/ich")).json(); } catch {}
  $("schlange").hidden = !ich.admin;
  $("schlange").textContent = `Warteschlange (${ich.wartet})`;
}

// Merkt sich über das Neuladen hinweg, welche Aufnahmen schon beim Server sind
let eingereicht = {};
try { eingereicht = JSON.parse(localStorage.getItem("eingereicht")) || {}; } catch {}
function marke(b) {
  let h = 2166136261;
  for (const x of b.getChannelData(0)) h = Math.imul(h ^ Math.round(x * 32767), 16777619);
  return `${b.length}-${h >>> 0}`;
}
function abhaken(b, text) {
  eingereicht[marke(b)] = text;
  try { localStorage.setItem("eingereicht", JSON.stringify(Object.fromEntries(Object.entries(eingereicht).slice(-200)))); } catch {}
}
function knopf(text, tun, name) {
  const k = document.createElement("button");
  k.textContent = text; if (name) k.setAttribute("aria-label", name);
  k.addEventListener("click", () => tun(k));
  return k;
}
function kisteFuellen() {
  $("kistenliste").replaceChildren(...Ton.eigene.map((b, i) => {
    const li = document.createElement("li"), nr = i + 1, titel = document.createElement("span");
    titel.textContent = `Nr. ${nr}, ${b.duration.toLocaleString("de-DE", { maximumFractionDigits: 1 })} s`;
    li.append(knopf("▶", () => Ton.anhoeren(b), `Nr. ${nr} anhören`), titel);
    const stand = document.createElement("em");
    stand.textContent = eingereicht[marke(b)] || "Nur hier"; // "Nur hier": aus der Zeit, als nichts automatisch hochging
    li.append(stand);
    li.append(knopf("✕", async () => { await Ton.weg(b); eigeneZeigen(); if (Ton.eigene.length) kisteFuellen(); else $("kiste").close(); }, `Nr. ${nr} von diesem Gerät löschen`));
    return li;
  }));
}
const OFFEN = "Kommt noch";
async function senden(b) {
  let a, d;
  try {
    a = await fetch("api/clips", { method: "POST", headers: { "x-sichael": "ja", "Content-Type": "audio/wav" }, body: Ton.wav(b) });
    d = await a.json();
  } catch { throw new Error("Keine Verbindung."); }
  if (a.status === 400) return abhaken(b, "Zu kurz oder leise"); // wird auch später nichts
  if (!a.ok && a.status !== 409) throw new Error(d.fehler);
  abhaken(b, d.status === "online" || d.fehler === "Ist schon online." ? "Online" : "Eingereicht");
}
// Was beim letzten Mal nicht durchkam, noch mal versuchen
async function nachholen() {
  if (!ich.einreichen) return;
  try { for (const b of Ton.eigene) if (eingereicht[marke(b)] === OFFEN) await senden(b); } catch (e) { console.warn(e); }
}
let ruheVorKiste = false;
$("meine").addEventListener("click", () => {
  ruheVorKiste = pausiert; ruhe(true); // sonst hört man beim Reinhören nichts
  $("hinweis").hidden = !ich.einreichen;
  kisteFuellen(); $("kiste").showModal();
});
$("kiste").addEventListener("close", () => { if (!ruheVorKiste) ruhe(false); });
$("zumachen").addEventListener("click", () => $("kiste").close());

async function verarbeiten(aufnahme) {
  let neu, fertig = 0;
  melden("Wird in Sichaels zerlegt …", 0);
  try { neu = await Ton.dazu(aufnahme); } catch (e) { console.warn(e); return melden("Das hat nicht geklappt. Probier es noch mal.", 6000); }
  eigeneZeigen();
  if (!neu.length) return melden("Nichts gehört. Lauter, sichael!", 6000);
  await werBinIch();
  if (!ich.einreichen) return melden(`${neu.length} × „ja, sichael“ aufgenommen. Liegt nur auf diesem Gerät.`, 6000);
  neu.forEach((b) => abhaken(b, OFFEN));
  try {
    for (const b of neu) { melden(`Wird hochgeladen: ${fertig + 1} von ${neu.length}`, 0); await senden(b); fertig++; }
    melden(`${fertig} × „ja, sichael“ ${ich.admin ? "ist online." : "hochgeladen. Nach der Freigabe hören es alle."}`, 6000);
  } catch (e) {
    return melden(`${fertig} von ${neu.length} hochgeladen. ${e.message} Der Rest wird später nachgeholt.`, 9000);
  }
  if (ich.admin) werBinIch();
  nachholen();
}
$("vergessen").addEventListener("click", async () => {
  if (!confirm("Alle eigenen Aufnahmen von diesem Gerät löschen?")) return;
  await Ton.vergessen(); eigeneZeigen(); $("kiste").close(); melden("Eigene Stimmen gelöscht.");
});

let rekorder = null, wartet = false;
$("aufnehmen").addEventListener("click", async () => {
  if (rekorder) return rekorder.stop();
  if (wartet) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return melden("Dein Browser kann nicht aufnehmen.");
  wartet = true;
  const taste = $("aufnehmen"), warStill = pausiert;
  let strom;
  try {
    Ton.mikro(true);
    strom = await navigator.mediaDevices.getUserMedia({ audio: true });
    ruhe(true); // sonst nimmt das Mikro die ganze Seite mit auf
    const stuecke = [];
    const r = new MediaRecorder(strom);
    r.ondataavailable = (e) => stuecke.push(e.data);
    r.onstop = async () => {
      clearTimeout(schluss);
      strom.getTracks().forEach((t) => t.stop());
      Ton.mikro(false);
      rekorder = null;
      taste.textContent = "Selbst sagen"; taste.classList.remove("laeuft");
      await verarbeiten(new Blob(stuecke, { type: r.mimeType }));
      if (!warStill) ruhe(false);
    };
    r.start();
    rekorder = r;
    const schluss = setTimeout(() => r.state === "recording" && r.stop(), 60000);
    taste.textContent = "Fertig"; taste.classList.add("laeuft");
    melden(`Sag: „ja, sichael“. Gern mehrmals, mit kurzer Pause dazwischen.${ich.einreichen ? " Wird danach hochgeladen, nach der Freigabe hören es alle." : ""}`, 0);
  } catch {
    strom?.getTracks().forEach((t) => t.stop());
    Ton.mikro(false);
    if (!warStill && pausiert) ruhe(false);
    melden("Ohne Mikrofon kein eigenes „ja, sichael“.");
  } finally { wartet = false; }
});

$("los").addEventListener("click", async () => {
  if (laeuft) return;
  laeuft = true;
  $("start").remove();
  $("pult").hidden = false;
  $("zaehler").textContent = `${gesagt.toLocaleString("de-DE")} × ja, sichael`;
  try { Ton.starten(); await Ton.laden(); eigeneZeigen(); } catch (e) { console.warn(e); }
  // Kurz auf den ersten Clip warten, damit es mit Ton losgeht
  for (let i = 0; i < 40 && !Ton.bereit; i++) await new Promise((r) => setTimeout(r, 50));
  werBinIch().then(nachholen);
  farbe();
  sichael({ x: innerWidth / 2, y: innerHeight * .4, art: "gummi", text: "ja, sichael!", groesse: Math.min(innerWidth, innerHeight * 1.3) * .13, ton: { hoehe: 1, effekt: "ohne", laut: 1 } });
  setTimeout(takt, 900);
});
document.addEventListener("visibilitychange", () => { if (!laeuft) return; if (!document.hidden) Ton.wecken(); if (!pausiert) Ton.still(document.hidden); });

// Vor dem Start ploppt es schon mal stumm im Hintergrund
(function vorspiel() {
  if (laeuft) return;
  if (!document.hidden && buehne.childElementCount < 6) sichael({ stumm: true, art: "plopp", x: zufall(.05, .95) * innerWidth, y: wahl([zufall(.04, .22), zufall(.8, .96)]) * innerHeight, groesse: zufall(18, 46) });
  setTimeout(vorspiel, 700);
})();
let titel = 0;
setInterval(() => { document.title = ["ja, sichael!", "JA, sichael!", "ja, SICHAEL!", "ja, sichael?"][titel++ % 4]; }, 1100);
