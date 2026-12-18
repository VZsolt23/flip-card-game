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
