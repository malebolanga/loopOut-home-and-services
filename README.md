# LoopOut

LoopOut is a marketplace for accommodation, local services, events and listings, built for South Africa.
Users can browse and save listings, message providers, request and manage bookings, leave reviews,
and use an AI help assistant.

## Repository layout

| Path | What it is |
| --- | --- |
| `api/` | Node.js / Express backend (ES modules) with MongoDB (Mongoose) and Firebase Admin auth. Entry point: `api/index.js` |
| `client/` | React + Vite web app (PWA), wrapped with Capacitor for Android and iOS |
| `scripts/maintenance/` | One-off database scripts (backfills, seeding). Run manually with `node` |
| `scratch/` | Ad-hoc debugging scripts, not used by the app |
| `render.yaml`, `firebase.json` | Deployment configuration (Render for API + web, Firebase for Hosting + Storage) |

## Local development

Requirements: Node.js 20 or 22, a MongoDB database.

```bash
# 1. Install
npm install
npm install --prefix client

# 2. Configure the backend
cp api/.env.example api/.env     # then fill in MONGO and JWT_SECRET at minimum

# 3. Run the API (http://localhost:3000)
npm run dev

# 4. Run the web app (separate terminal, http://localhost:5173, proxies /api to the API)
cd client && npm run dev
```

Tests: `npm test` (the backend tests use `mongodb-memory-server`, which downloads a MongoDB binary on first run).

## Environment variables

Backend variables are documented in [`api/.env.example`](api/.env.example). In production `MONGO` and `JWT_SECRET`
are required; the server refuses to start without them. `CLIENT_URL`, `APP_URL`, `BACKEND_URL`, `EMAIL_USER`,
`EMAIL_PASS` and `FIREBASE_SERVICE_ACCOUNT_JSON` are strongly recommended.

Passenger taxi dispatch requires `TAXI_BASE_FARE_RAND` and `TAXI_PER_KM_RATE_RAND` to be set in the API environment. Drivers are offered rides inside `TAXI_DISPATCH_RADIUS_KM`; requests stay active for up to 10 minutes and retry with an expanding radius up to `TAXI_MAX_DISPATCH_RADIUS_KM`. An admin-only 30-day demand and wait-time summary is available at `/api/taxi/admin/metrics?days=30`.

Set `TAXI_ROUTING_BASE_URL` to an OSRM-compatible routing service for driving-route distances. If no route service is configured or it is temporarily unavailable, the fare uses a distance approximation and the app labels it as approximate. Configure `CONTACT_EMAIL` to choose the Contact form inbox; it defaults to `EMAIL_USER`.
Quotes use the configured base fare plus the per-kilometre rate and are estimates; the driver confirms a final fare
and the passenger approves it before pickup. `TAXI_DISPATCH_RADIUS_KM` defaults to 15 km.

Web client variables are in [`client/.env.example`](client/.env.example). `VITE_API_BASE_URL` is needed whenever the
client is **not** served by the API itself (Firebase Hosting build, Android, iOS). If it is missing, those builds fall
back to the production API URL.

### CORS

The API only accepts credentialed browser requests from: `CLIENT_URL`, `APP_URL`, `RENDER_EXTERNAL_URL`, the Firebase
Hosting domains, `localhost` / `127.0.0.1` (any port), the Capacitor origins, and anything listed in the comma-separated
`CORS_ALLOWED_ORIGINS`. Origins are matched exactly. Add new front-end domains there.

## Deployment

- **API + web (Render):** `render.yaml` builds the client and serves it from the API (`npm run build`, `npm start`).
  Health check: `GET /api/health`.
- **Web only (Firebase Hosting):** GitHub Actions in `.github/workflows` build `client/` and deploy it. Set the
  repository variable `VITE_API_BASE_URL` (and the secret `VITE_GOOGLE_MAPS_API_KEY`) if they differ from the defaults.
- **Android / iOS:** see [`client/ANDROID_RELEASE.md`](client/ANDROID_RELEASE.md) and
  [`client/IOS_RELEASE.md`](client/IOS_RELEASE.md). The Play Store listing text is in
  [`PLAY_STORE_LISTING.md`](PLAY_STORE_LISTING.md).

## Security notes

- Never commit `.env` files, service-account JSON, keystores (`*.jks`) or `keystore.properties`; they are git-ignored.
- Firebase web API keys and `google-services.json` are public client configuration by design. Protect the project with
  Firebase security rules (`storage.rules`) and by restricting API keys to your domains.
- The AI endpoints have a stricter per-IP rate limit (`AI_RATE_LIMIT`, default 40 requests per 10 minutes).
