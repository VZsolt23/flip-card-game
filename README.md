# Flip – Pontszámláló

Pontszámláló a Flip kártyajátékhoz (React + Vite). Aki eléri a 200 pontot, nyer.

```
yarn install
yarn dev        # fejlesztői szerver
yarn dev --host # elérhető a LAN-on is
yarn build      # produkciós build a dist mappába
```

## Netlify

A `netlify.toml` tartalmazza a beállításokat (build: `yarn build`, publish: `dist`).
Netlify-on: *Add new site → Import an existing project*, válaszd ki a repót – minden más automatikus.

## Élő session (többen látják az állást)

A házigazda az **Élő session indítása** gombbal kódot kap, a többiek a kóddal vagy a linkkel (`/?s=KÓD`) csatlakoznak, és csak nézik az állást (2 másodpercenként frissül). Csak a házigazda ír.

A háttér egy Netlify Function (`netlify/functions/session.mjs`) + Netlify Blobs, külön beállítás nem kell. Helyben:

```
npx netlify-cli dev   # http://localhost:8888
```

A sima `yarn dev` alatt az online megosztás nem működik (nincs függvény), a játék maga igen.
