# ja, sichael!

ja, sichael! Läuft auf https://ja.sichael.de und kann nichts.

Statische Seite ohne Abhängigkeiten, ausgeliefert von nginx im Container. Eigene Aufnahmen und
Sprachnachrichten bleiben im Browser (IndexedDB) und werden nie hochgeladen.

- Update auf dem VPS: `git pull && docker compose up -d --build`
- Der Container hängt nur im Docker-Netz `vps-web`. Dort leitet der Webserver des VPS `ja.sichael.de` an `ja-sichael:8080` weiter.
- Stimmen neu rendern: `tools/stimmen.py`, Anleitung steht oben in der Datei. "Sichael" klingt wie Michael mit S.

Stimmen: [Piper](https://huggingface.co/rhasspy/piper-voices), Thorsten-Voice und Kerstin (CC0), Karlsson, Ramona und Eva
(M-AILABS). Schriften: Google Fonts über Fontsource (OFL 1.1, Special Elite Apache 2.0).
