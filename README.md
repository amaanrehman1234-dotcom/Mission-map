# Mission Map

A mobile web app that turns your Google Calendar into "missions" on a live map, then routes and navigates you to them turn by turn. No server, no backend, no account.

**Live demo:** https://amaanrehman1234-dotcom.github.io/mission-map/

| Browse | Route | Navigate | Splash |
|---|---|---|---|
| ![Browse](docs/shots/01-browse.png) | ![Route](docs/shots/04-route-drive.png) | ![Navigate](docs/shots/07-nav.png) | ![Splash](docs/shots/09-splash.png) |

## What it does

- Reads your primary Google Calendar (read-only) and plots each event with a location as a pin on the map.
- Sorts missions by distance from where you are right now.
- Search any place (Photon / TomTom Search) and set it as a destination.
- Drive and walk routes with live-traffic ETAs; transit hands off to Apple Maps or Google Maps.
- In-app turn-by-turn: position snapping, step advance, off-route detection, re-route, spoken prompts, wake lock.
- Installable PWA (Add to Home Screen), with an offline shell via a Service Worker.

## Why it's built this way

- **No server.** Static files on GitHub Pages. Nothing to host, patch or pay for, and no backend that could leak data.
- **No card anywhere.** TomTom's free tier needs no payment method, so hitting a quota means a 403, never a bill.
- **Keys stay on the device.** You paste your own TomTom key and Google client ID into Settings; they live in `localStorage` for that origin and go only to the API they belong to. The TomTom key is restricted with a domain whitelist.
- **Google OAuth redirect flow.** Sign-in is a full-page redirect to Google and back, with the token read from the URL hash and cleared immediately. It avoids popup blockers, which matters in an iOS standalone app. Scope is `calendar.readonly` only.
- **Event bus.** Modules (`location`, `route`, `nav`, `missions`, HUD, voice) talk through a tiny pub/sub in `js/bus.js` rather than importing each other. Features can be added or removed without touching their neighbours.
- **Dependency injection for tests.** Network, clock, storage and geolocation are passed into modules, so the 55 unit tests run in plain Node with no browser and no mocking library.
- **Line budget.** The app plus tests is about 2.1K lines against a 2.3K ceiling, and the only runtime dependency is MapLibre GL JS (vendored). Everything else is platform APIs and vanilla ES modules.

## Architecture

```
Settings sheet -> localStorage (tomtomKey, googleClientId)

auth.js --OAuth redirect--> Google --#access_token--> app
   |
   v
calendar.js --events.list--> googleapis.com --> events --> missions.js (sort by distance)

route.js / geocode.js --?key=--> api.tomtom.com (Routing, Search)
TomTom flow tiles --------------> MapLibre vector layer
TRANSIT tab --> external hand-off (Apple Maps / Google Maps)

device GPS / compass
   |
   v
location.js --bus: loc:fix, loc:heading--> navmap.js (arrow, camera)  missions.js (re-sort)

dest:set --> routecard.js --route.js--> route:result --> navmap.js (draw)
START    --> nav.js (snap, step, off-route, ETA, arrive)
                 --bus: nav:*--> navhud.js, voice.js, wake lock

UI mode: browse -> route -> nav -> browse   (bus: ui:mode)
```

## Tech

- **Map:** MapLibre GL JS, OpenFreeMap vector tiles (OpenStreetMap data), custom light style.
- **Routing, search, traffic:** TomTom Routing, Search and Traffic Flow APIs.
- **Geocoding of event locations:** Photon (OSM-based), cached locally.
- **Calendar:** Google Calendar API (read-only) via OAuth.
- **App:** vanilla ES modules, no framework, no bundler, no build step. Service Worker for the offline shell.

## Testing

- **55 unit tests** (`node:test`) cover routing, geometry, nav engine, off-route logic, calendar parsing, auth redirect handling, settings, voice and CSS/map style rules.
- **8 Playwright e2e tests** run the real app in a mobile viewport with all external APIs mocked and a recorded GPS track replayed as a fake drive.

```sh
npm ci
npm test        # unit tests, plain Node
npm run e2e     # Playwright (needs a Chromium install; serves the app on :8000)
```

## Setup

You need two free credentials. Neither is committed anywhere; you paste them into the app.

**TomTom key**

1. Sign up at developer.tomtom.com (no card).
2. Create one key with Routing, Search and Traffic enabled.
3. Add a domain whitelist for the host that serves the app (`<user>.github.io`, plus `localhost` for development).

**Google OAuth client ID**

1. In console.cloud.google.com create a project and enable the Google Calendar API.
2. Google Auth Platform: audience External, status Testing, add your account as a test user.
3. Data access: add the scope `https://www.googleapis.com/auth/calendar.readonly`.
4. Create an OAuth client ID of type Web application.
   - Authorized JavaScript origins: `https://<user>.github.io` and `http://localhost:8000`.
   - Authorized redirect URIs: `https://<user>.github.io/mission-map/` and `http://localhost:8000/`.
5. Copy the client ID only. Never create or commit a client secret.
6. The first sign-in shows "Google hasn't verified this app". Choose Advanced, then continue.

Open the app, go to **Settings**, paste both values, tap Test key, then Sign in with Google. To run locally: `npm start` and open http://localhost:8000 (keys are per origin, so paste them again).

## Known limits

- iOS PWAs get location in the foreground only. Locking the screen or switching apps pauses GPS, voice and navigation.
- No CarPlay, no lock-screen directions. This is not an Apple Maps replacement.
- Transit is a hand-off to Apple or Google Maps, not in-app steps.
- Google "Testing" mode means consent lapses about every 7 days; expect to re-consent weekly. Tokens last one hour; reconnecting is one tap.
- Keys are visible to anyone with access to your browser (localStorage, network tab). The domain whitelist limits abuse but does not make a key secret.

## Credits

- Map data (c) OpenStreetMap contributors (ODbL).
- Vector tiles by OpenFreeMap, schema by OpenMapTiles.
- Routing, search and traffic (c) TomTom.
- MapLibre GL JS (BSD-3-Clause).
- Typeface: Barlow (SIL OFL), self-hosted. Geocoding by Photon.

## Disclaimer

The visual style is inspired by open-world game HUDs. There is no affiliation with any game publisher, and no game assets, names, logos or fonts are used.

## License

MIT. See [LICENSE](LICENSE). Vendored libraries and fonts keep their own licenses (`vendor/LICENSE`, `vendor/fonts/OFL.txt`).
