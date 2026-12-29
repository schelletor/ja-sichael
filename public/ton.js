"use strict";
/* Alles, was man hört: fertige Clips, eigene Aufnahmen, Effekte */
const Ton = (() => {
  const MAX_STIMMEN = 16, MAX_EIGENE = 80, RATE = 24000;
  const zufall = (a, b) => a + Math.random() * (b - a);
  const wahl = (liste) => liste[Math.floor(Math.random() * liste.length)];
  let ctx, master, hallRaum, verzerrung;
  const clips = [], eigene = [], fremde = []; // fremde: freigegebene Aufnahmen vom Server
  const aktiv = new Set();

  /* iPhones schalten Web Audio mit dem Stummschalter ab, "playback" hebt das auf (ab iOS 16.4).
     Zum Aufnehmen braucht iOS einen anderen Modus, sonst verweigert es das Mikrofon. */
  const sitzung = (typ) => { try { if (navigator.audioSession) navigator.audioSession.type = typ; } catch (e) { console.warn(e); } };
  let stille = null; // ältere iPhones: ein lautloses <audio> in Schleife bewirkt dasselbe
  function stilleSpielen() {
    if (navigator.audioSession || !/iPhone|iPad|iPod/.test(navigator.userAgent)) return;
    if (!stille) {
      stille = new Audio(URL.createObjectURL(new Blob([wav(ctx.createBuffer(1, RATE, RATE))], { type: "audio/wav" })));
      stille.loop = true;
    }
    stille.play().catch((e) => console.warn(e));
  }
  // Nach Anruf, App-Wechsel oder Aufnahme hält iOS den Ton an, der nächste Tipp weckt ihn wieder
  function wecken() {
    if (!ctx || mikroAn) return;
    if (ctx.state !== "running") ctx.resume().catch((e) => console.warn(e));
    if (!stille || stille.paused) stilleSpielen();
  }
  let mikroAn = false;
  function mikro(an) {
    mikroAn = an;
    if (an) stille?.pause();
    sitzung(an ? "play-and-record" : "playback");
    if (!an) wecken();
  }

  // Muss direkt im Tipp laufen. Auf resume() wird nicht gewartet, das kann auf iPhones hängen bleiben
  function starten() {
    if (ctx) return wecken();
    sitzung("playback");
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    // Limiter am Ende, damit auch 16 Sichaels gleichzeitig keine Ohren kosten
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14; limiter.ratio.value = 20; limiter.attack.value = .002; limiter.release.value = .2;
    master = ctx.createGain(); master.gain.value = .7;
    master.connect(limiter).connect(ctx.destination);

    hallRaum = ctx.createBuffer(2, ctx.sampleRate * 2.5, ctx.sampleRate);
    for (let k = 0; k < 2; k++) {
      const d = hallRaum.getChannelData(k);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
    }
    verzerrung = Float32Array.from({ length: 1024 }, (_, i) => Math.tanh((i / 512 - 1) * 9) * .6);
    ladeFremde().catch((e) => console.warn(e)).finally(() => { nachgesehen = true; if (!eigene.length && !fremde.length) ziehen(); });
    wecken();
    for (const typ of ["touchend", "click", "keydown"]) addEventListener(typ, wecken, true);
  }

  async function ladeClips() {
    const namen = await (await fetch("stimmen/liste.json")).json();
    namen.sort(() => Math.random() - .5);
    await Promise.all(namen.map(async (n) => {
      try { clips.push(await dekodieren(await (await fetch(`stimmen/${n}.mp3`)).arrayBuffer())); } catch (e) { console.warn(n, e); }
    }));
  }
  async function ladeFremde() {
    const ids = await (await fetch("api/clips")).json();
    await Promise.all(ids.map(async (id) => {
      try { fremde.push(await dekodieren(await (await fetch(`clips/${id}.wav`)).arrayBuffer())); } catch (e) { console.warn(id, e); }
    }));
  }
  // Callback-Form, weil ältere Safaris kein Promise liefern
  const dekodieren = (daten) => new Promise((ja, nein) => ctx.decodeAudioData(daten, ja, nein));

  // Jeder Effekt verdrahtet Quelle -> Ziel und nennt seinen Nachklang in Sekunden
  const EFFEKTE = {
    ohne(q, z) { q.connect(z); return 0; },
    hall(q, z) {
      const c = ctx.createConvolver(), g = ctx.createGain();
      c.buffer = hallRaum; g.gain.value = .9;
      q.connect(z); q.connect(c).connect(g).connect(z); return 2.5;
    },
    echo(q, z) {
      const d = ctx.createDelay(1), g = ctx.createGain();
      d.delayTime.value = zufall(.14, .4); g.gain.value = .55;
      q.connect(z); q.connect(d); d.connect(g).connect(d); d.connect(z); return 3;
    },
    telefon(q, z) {
      const f = ctx.createBiquadFilter(), g = ctx.createGain();
      f.type = "bandpass"; f.frequency.value = 1500; f.Q.value = 1.8; g.gain.value = 2;
      q.connect(f).connect(g).connect(z); return 0;
    },
    megafon(q, z) {
      const w = ctx.createWaveShaper(), f = ctx.createBiquadFilter();
      w.curve = verzerrung; f.type = "highpass"; f.frequency.value = 500;
      q.connect(w).connect(f).connect(z); return 0;
    },
    unterwasser(q, z) {
      const f = ctx.createBiquadFilter(), g = ctx.createGain();
      f.type = "lowpass"; f.frequency.value = 480; f.Q.value = 7; g.gain.value = 1.4;
      q.connect(f).connect(g).connect(z); return 0;
    },
    roboter(q, z, ende) {
      const ring = ctx.createGain(), o = ctx.createOscillator(), g = ctx.createGain();
      ring.gain.value = 0; o.frequency.value = zufall(35, 95); g.gain.value = 1.8;
      o.connect(ring.gain); q.connect(ring).connect(g).connect(z); o.start(); ende.push(o); return 0;
    },
    eierig(q, z, ende, src) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = zufall(1.5, 7); g.gain.value = src.playbackRate.value * zufall(.12, .3);
      o.connect(g).connect(src.playbackRate); o.start(); ende.push(o); q.connect(z); return 0;
    },
    abschmieren(q, z, _e, src) {
      const t = ctx.currentTime, r = src.playbackRate.value;
      src.playbackRate.setValueAtTime(r, t);
      src.playbackRate.exponentialRampToValueAtTime(r * wahl([.45, .55, 1.9]), t + src.buffer.duration / r);
      q.connect(z); return 0;
    },
  };
  const EFFEKTNAMEN = Object.keys(EFFEKTE);

  function rueckwaerts(b) {
    const neu = ctx.createBuffer(1, b.length, b.sampleRate);
    neu.getChannelData(0).set(b.getChannelData(0).slice().reverse());
    return neu;
  }

  // Nur echte Aufnahmen. Die Computerstimmen springen bloß ein, wenn es gar keine gibt
  let zuletzt = null, nachgesehen = false, ersatz = false;
  function ziehen() {
    const echte = [...eigene, ...fremde], topf = echte.length ? echte : clips;
    if (!topf.length) {
      if (nachgesehen && !ersatz) { ersatz = true; ladeClips().catch((e) => { ersatz = false; console.warn(e); }); }
      return null;
    }
    const neu = topf.filter((c) => c !== zuletzt); // nicht zweimal direkt hintereinander
    return zuletzt = wahl(neu.length ? neu : topf);
  }

  /* o: { hoehe, seite (-1..1), laut, effekt } — gibt { dauer, stop } zurück oder null */
  function sag(o = {}) {
    if (!ctx || ctx.state !== "running" || aktiv.size >= MAX_STIMMEN) return null;
    const clip = ziehen();
    if (!clip) return null;
    const src = ctx.createBufferSource(), ende = [];
    src.buffer = o.hoehe === undefined && Math.random() < .04 ? rueckwaerts(clip) : clip;
    src.playbackRate.value = o.hoehe ?? (Math.random() < .4 ? zufall(.92, 1.1) : 2 ** zufall(-1, .95));
    const raus = ctx.createGain();
    raus.gain.value = o.laut ?? zufall(.5, 1);
    if (ctx.createStereoPanner) {
      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.max(-1, Math.min(1, o.seite ?? 0)) * .85;
      raus.connect(pan).connect(master);
    } else raus.connect(master);
    const effekt = o.effekt ?? (Math.random() < .45 ? "ohne" : wahl(EFFEKTNAMEN));
    const nachklang = EFFEKTE[effekt](src, raus, ende, src);
    const stimme = { dauer: src.buffer.duration / src.playbackRate.value, stop() { try { src.stop(); } catch {} } };
    aktiv.add(stimme);
    src.onended = () => {
      aktiv.delete(stimme);
      ende.forEach((n) => n.stop());
      setTimeout(() => raus.disconnect(), nachklang * 1000);
    };
    src.start();
    return stimme;
  }
  function still(an) {
    if (!ctx) return;
    master.gain.setTargetAtTime(an ? 0 : .7, ctx.currentTime, .03);
    if (an) for (const s of aktiv) s.stop();
  }

  /* ---- Eigene Stimmen ---- */
  // Aufnahmen an den Pausen in einzelne "ja, sichael" zerlegen
  function zerlegen(buffer) {
    const sr = buffer.sampleRate, n = buffer.length, mono = new Float32Array(n);
    for (let k = 0; k < buffer.numberOfChannels; k++) {
      const d = buffer.getChannelData(k);
      for (let i = 0; i < n; i++) mono[i] += d[i] / buffer.numberOfChannels;
    }
    const f = Math.round(sr * .02), pegel = [];
    for (let i = 0; i + f <= n; i += f) {
      let s = 0;
      for (let j = i; j < i + f; j++) s += mono[j] * mono[j];
      pegel.push(Math.sqrt(s / f));
    }
    const sortiert = [...pegel].sort((a, b) => a - b);
    const leise = sortiert[Math.floor(sortiert.length * .1)] || 0, laut = sortiert[Math.floor(sortiert.length * .95)] || 0;
    if (laut < .003) return [];
    // Grundrauschen beachten, aber nie so hoch, dass bei pausenlosem Reden alles wegfällt
    const schwelle = Math.max(laut * .08, Math.min(leise * 2.5, laut * .3));
    // 0,35 s Stille trennt; die kurze Pause zwischen "ja" und "sichael" soll drinbleiben
    const teile = [], pause = 18, laengste = 6 / .02;
    let von = -1, letzte = -1;
    const zu = () => { if (von >= 0 && letzte - von >= 12) teile.push([von, letzte]); von = -1; };
    pegel.forEach((p, i) => {
      if (p > schwelle) { if (von < 0) von = i; letzte = i; }
      if (von >= 0 && (i - letzte > pause || i - von >= laengste)) zu();
    });
    zu();
    return teile.map(([a, b]) => {
      const start = Math.max(0, (a - 4) * f), stop = Math.min(n, (b + 6) * f), schritt = sr / RATE;
      const aus = new Float32Array(Math.floor((stop - start) / schritt));
      let spitze = 0;
      for (let i = 0; i < aus.length; i++) {
        const x = start + i * schritt, l = Math.floor(x), r = x - l;
        aus[i] = mono[l] * (1 - r) + (mono[l + 1] || 0) * r;
        spitze = Math.max(spitze, Math.abs(aus[i]));
      }
      const g = spitze ? Math.min(12, .85 / spitze) : 1, rand = 240;
      for (let i = 0; i < aus.length; i++) aus[i] *= g * Math.min(1, i / rand, (aus.length - 1 - i) / rand);
      return aus;
    });
  }
  const merken = (samples) => {
    const b = ctx.createBuffer(1, samples.length, RATE);
    b.getChannelData(0).set(samples);
    eigene.push(b);
    if (eigene.length > MAX_EIGENE) eigene.shift();
    return b;
  };
  async function dazu(blob) {
    const teile = zerlegen(await dekodieren(await blob.arrayBuffer())).slice(0, MAX_EIGENE);
    const neu = teile.map(merken);
    await speichern().catch(() => {}); // z. B. im privaten Modus: dann nur bis zum Neuladen
    return neu;
  }

  // Bleibt im Browser (IndexedDB), geht nie an den Server
  const db = (modus, tun) => new Promise((ja, nein) => {
    const auf = indexedDB.open("ja-sichael", 1);
    auf.onupgradeneeded = () => auf.result.createObjectStore("stimmen");
    auf.onerror = () => nein(auf.error);
    auf.onsuccess = () => {
      const t = auf.result.transaction("stimmen", modus), r = tun(t.objectStore("stimmen"));
      t.oncomplete = () => { auf.result.close(); ja(r.result); };
      t.onerror = t.onabort = () => { auf.result.close(); nein(t.error); };
    };
  });
  const speichern = () => db("readwrite", (s) => s.put(eigene.map((b) => b.getChannelData(0).slice()), "eigene"));
  async function laden() {
    try { (await db("readonly", (s) => s.get("eigene")) || []).forEach(merken); } catch {}
    return eigene.length;
  }
  function wav(b) {
    const d = b.getChannelData(0), v = new DataView(new ArrayBuffer(44 + d.length * 2));
    const text = (o, t) => [...t].forEach((z, i) => v.setUint8(o + i, z.charCodeAt(0)));
    text(0, "RIFF"); v.setUint32(4, 36 + d.length * 2, true); text(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); text(36, "data"); v.setUint32(40, d.length * 2, true);
    d.forEach((x, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true));
    return v.buffer;
  }
  // Zum Reinhören, auch wenn die Bühne gerade Ruhe hat
  let probe;
  function anhoeren(b) {
    try { probe?.stop(); } catch {}
    probe = ctx.createBufferSource(); probe.buffer = b; probe.connect(ctx.destination); probe.start();
  }
  async function weg(b) { eigene.splice(eigene.indexOf(b), 1); await speichern().catch(() => {}); }
  async function vergessen() { eigene.length = 0; await db("readwrite", (s) => s.delete("eigene")).catch(() => {}); }

  return { starten, wecken, mikro, sag, still, dazu, laden, vergessen, weg, wav, anhoeren, get eigene() { return [...eigene]; }, get bereit() { return eigene.length + fremde.length + clips.length; } };
})();
