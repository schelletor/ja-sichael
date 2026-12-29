"""Rendert alle "ja, sichael"-Clips mit Piper nach public/stimmen/.

pip install piper-tts, ffmpeg muss da sein. Aufruf: python tools/stimmen.py <ordner-mit-den-onnx-modellen>
Modelle: https://huggingface.co/rhasspy/piper-voices (Ordner de/de_DE)
"""
import glob, json, subprocess, sys, wave, tempfile, os, unicodedata
from pathlib import Path
from piper_tts import PiperVoice, SynthesisConfig

MODELLE = sys.argv[1]
ZIEL = Path(__file__).parent.parent / "public" / "stimmen"

# Lautschrift statt Text, sonst betont die Software "Sichael" falsch (soll klingen wie Michael mit S)
JA, S = "jˈɑː", "zˈɪçaˌeːl"
P = {
    "normal":  f"{JA}, {S}.",
    "ruf":     f"{JA}, {S}!",
    "frage":   f"{JA}, {S}?",
    "lang":    f"{JA}ːːːː, zˈɪːːːçaˌeːːːːl!",
    "hinten":  f"{JA}, zˈɪçaˌeːːːːːːl!",
    "vorne":   f"{JA}ːːːːːːː, {S}.",
    "doppelt": f"{JA}, {JA}, {JA}, {S}!",
    "mantra":  f"{JA}, {S}. {JA}, {S}. {JA}, {S}!",
    "stotter": f"j, j, {JA}, z, zˈɪ, {S}!",
    "getrennt": f"{JA}. zˈɪ. çˈa. ˈeːl.",
}
E, K, KA, R, V = "thorsten_emotional", "kerstin", "karlsson", "ramona", "eva_k"
# (Name, Modell, Sprecher, Variante, Tempo: groß = langsam)
CLIPS = [
    ("amuesiert-1", E, 0, "ruf", 1), ("amuesiert-2", E, 0, "lang", 1.1), ("amuesiert-3", E, 0, "doppelt", .9),
    ("wuetend-1", E, 1, "ruf", .9), ("wuetend-2", E, 1, "getrennt", 1), ("wuetend-3", E, 1, "mantra", .7),
    ("angeekelt-1", E, 2, "normal", 1.1), ("angeekelt-2", E, 2, "vorne", 1.1),
    ("betrunken-1", E, 3, "normal", 1.2), ("betrunken-2", E, 3, "lang", 1.3), ("betrunken-3", E, 3, "stotter", 1.3),
    ("sachlich-1", E, 4, "normal", 1), ("sachlich-2", E, 4, "mantra", .55),
    ("muede-1", E, 5, "normal", 1.3), ("muede-2", E, 5, "vorne", 1.4),
    ("ueberrascht-1", E, 6, "frage", 1), ("ueberrascht-2", E, 6, "hinten", 1),
    ("fluestern-1", E, 7, "normal", 1.2), ("fluestern-2", E, 7, "frage", 1), ("fluestern-3", E, 7, "lang", 1.3),
    ("kerstin-1", K, None, "ruf", 1), ("kerstin-2", K, None, "frage", 1.2), ("kerstin-3", K, None, "lang", 1),
    ("karlsson-1", KA, None, "ruf", 1), ("karlsson-2", KA, None, "vorne", 1.2), ("karlsson-3", KA, None, "doppelt", .7),
    ("ramona-1", R, None, "normal", 1), ("ramona-2", R, None, "hinten", 1), ("ramona-3", R, None, "mantra", .6),
    ("eva-1", V, None, "ruf", 1), ("eva-2", V, None, "getrennt", 1), ("eva-3", V, None, "frage", 1.6),
    ("sachlich-3", E, 4, "hinten", 1.2), ("wuetend-4", E, 1, "lang", 1), ("ueberrascht-3", E, 6, "doppelt", .9),
    ("betrunken-4", E, 3, "mantra", 1), ("angeekelt-3", E, 2, "getrennt", 1.1), ("kerstin-4", K, None, "mantra", .6),
    ("karlsson-4", KA, None, "frage", 1.5), ("eva-4", V, None, "doppelt", .8), ("ramona-4", R, None, "vorne", 1.2),
]

ZIEL.mkdir(parents=True, exist_ok=True)
for alt in ZIEL.glob("*.mp3"):
    alt.unlink()
geladen = {}
for name, modell, sprecher, variante, tempo in CLIPS:
    v = geladen.setdefault(modell, None) or PiperVoice.load(glob.glob(f"{MODELLE}/de_DE-{modell}-*.onnx")[0])
    geladen[modell] = v
    # Zerlegt (NFD), sonst verschlucken die Modelle das "ch"
    ids = v.phonemes_to_ids(list(unicodedata.normalize("NFD", P[variante])))
    audio = v.phoneme_ids_to_audio(ids, SynthesisConfig(speaker_id=sprecher, length_scale=tempo, noise_scale=.8, noise_w_scale=.9))
    if isinstance(audio, tuple):
        audio = audio[0]
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as t:
        with wave.open(t, "wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(v.config.sample_rate)
            w.writeframes((audio.clip(-1, 1) * 32767).astype("int16").tobytes())
    stille = "silenceremove=start_periods=1:start_threshold=-45dB"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", t.name, "-af",
        f"{stille},areverse,{stille},areverse,loudnorm=I=-16:TP=-1.5", "-ar", "24000", "-ac", "1", "-b:a", "56k",
        "-map_metadata", "-1", str(ZIEL / f"{name}.mp3")], check=True)
    os.unlink(t.name)
(ZIEL / "liste.json").write_text(json.dumps([c[0] for c in CLIPS]) + "\n")
print(len(CLIPS), "Clips")
