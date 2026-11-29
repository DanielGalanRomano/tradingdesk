# Trading Desk – Tracker automático

1. Creá un repositorio **público** en GitHub (en privados, los minutos gratis de Actions no alcanzan para correr cada 15 min).
2. Subí el contenido de esta carpeta (incluida `.github/workflows/tracker.yml`; si el navegador no deja subir carpetas ocultas, usá *Add file → Create new file* y escribí la ruta `.github/workflows/tracker.yml`).
3. *Settings → Pages* → Source: *Deploy from a branch* → `main` / `(root)`.
4. *Actions* → tracker → *Run workflow* para la primera corrida. Después corre solo cada ~15 min.
5. Abrí `https://TU-USUARIO.github.io/TU-REPO/`.

Variables opcionales (en el yml, bajo `env:`): `TOP_N` (pares a escanear, 100 por defecto), `MAX_AGE_H` (48).
Si el workflow falla con "Binance bloquea la IP", corré `node tracker.mjs` en tu PC (Node 20+) o en un VPS fuera de EE.UU.
