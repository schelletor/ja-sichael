# ja, sichael!

ja, sichael! Läuft auf https://ja.sichael.de und kann nichts.

Kleiner Node-Server ohne npm-Abhängigkeiten, keine Datenbank.

Aufnahmen werden direkt nach dem Einsprechen hochgeladen, eine Kopie bleibt im Browser (IndexedDB). Sie warten,
bis der Admin sie auf `/admin` freigibt. Erst dann hört sie jeder. Lädt der Admin selbst hoch, geht es sofort online.
Zu hören sind nur echte Aufnahmen. Die Computerstimmen springen nur ein, solange es keine einzige gibt.
Grenzen: 8 Sekunden pro Clip, 60 pro Tag und Anschluss, 300 wartende, 400 online (oben in `server.js`).

- Einrichten: `cp .env.example .env`, `ADMIN_PASSWORD` eintragen. Ohne Passwort läuft die Seite, nur Admin und Einreichen sind aus.
- Neues Passwort: `.env` ändern, `docker compose up -d`. Alte Logins sind damit ungültig.
- Die Clips liegen im Volume `ja-sichael_daten` und überstehen Updates. Tests: `npm test`
- Update auf dem VPS: `git pull && docker compose up -d --build`
- Der Container hängt nur im Docker-Netz `vps-web`. Dort leitet der Webserver des VPS `ja.sichael.de` an `ja-sichael:8080` weiter.
- Stimmen neu rendern: `tools/stimmen.py`, Anleitung steht oben in der Datei. "Sichael" klingt wie Michael mit S.

Stimmen: [Piper](https://huggingface.co/rhasspy/piper-voices), Thorsten-Voice und Kerstin (CC0), Karlsson, Ramona und Eva
(M-AILABS). Schriften: Google Fonts über Fontsource (OFL 1.1, Special Elite Apache 2.0).
