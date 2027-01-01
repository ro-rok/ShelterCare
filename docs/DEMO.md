# Browser-local synthetic demo

The public demo is a separate static Vite application under `demo/`. It is not a production mode, not a production API client and not evidence of MongoDB transaction behavior.

## Isolation architecture

It has two pages: the website at `/` (`demo/index.html`, `demo/src/site/`) and the app at `/app/` (`demo/app/index.html`, `demo/src/rounds/`). `/app/?tour=1` plays an eight-stop guided demo. It has its own Vite configuration:

```bash
npm run demo:build
npm run demo:preview   # local static preview
npm run check:demo     # static isolation scan
```

`demo/dist/` contains static assets only and is ignored by git. It can be hosted as a separate static deployment. For a Vercel static project, use build command `npm run demo:build`, output directory `demo/dist`, and no environment variables. Do not attach the production MongoDB/Cloudinary project variables to that deployment.

The app page shows the working app's own screens (`components/rounds/`, with a few pure rules from `lib/domain/` and `utils/`). The bundle does not import Mongoose, server routes, Cloudinary, Twilio/Meta modules, production cookies or production environment variables. `scripts/check-demo.mjs` fails if production API paths, provider endpoints, server module imports or secret-variable names appear in built assets. The final verification also inspects actual browser network requests.

Isolation is architectural; it is not a client-controlled `demo` flag sent to production routes.

## Inside the working app

`npm run build` also runs `npm run site:build`, which builds the same two pages into `public/site-files/` (ignored by git), runs the isolation scan on them, and lets the app serve them: the website at `/`, the demo at `/demo`, and a **Log in** link to `/app/login`. The working app lives under `/app`. They share an address, not code: the website and demo still call no API. With `npm run dev`, run `npm run site:build` once first if you need `/` and `/demo`.

## Third-party pieces

The website's scroll motion uses GSAP 3.15.1, under [GSAP's own no-charge licence](https://gsap.com/standard-license), which is not an open-source licence. Only the website imports it, never the app. Both use the Bricolage Grotesque and Hanken Grotesk fonts (SIL Open Font License), served from the build itself.

## Adapter boundary

The screens are written against one interface, `Api` in `components/rounds/model/api.ts`. The working app hands them `lib/client/rounds-http.ts`, which calls the signed-in HTTP API. The demo hands them `demo/src/rounds/engine/api.ts`, which changes invented records held in the browser. The demo never imports the production adapter, and nothing is chosen by a flag sent to the server. `tests/unit/demo.test.ts` checks the demo's sources for server imports, environment variables and network calls.

## Browser-local persistence

`demo/src/rounds/engine/store.ts`:

- `localStorage` under `sheltercare.public-demo.v1`, state schema `2`;
- records are written for the current day, so a copy from another day, or from the earlier demo, is replaced by fresh records;
- malformed, oversized or unexpected data is set aside under `.corrupted`, never merged, and the page says so;
- if storage is blocked or full, the demo carries on in memory and says so;
- state is capped at 1 MiB; only very small images are kept inline;
- **Start again** clears and reseeds; the embedded copy on the website keeps nothing.

Browser data is visitor-controlled and never influences production authorization.

## Simulated roles

Paravet, doctor and administrator, switched with one press and labelled as simulated. The demo mirrors the role rules so the screens behave as they would, but it is not the authorization system. The sign-in form accepts only the invented accounts and the demo passphrase shown beside it. No password typed into the demo is stored.

## What it shows

The round, register, animal record, admission, corrections, ABC-to-IPD transfer, release and reopening, documents (bundled invented fixtures, or a sample file), history, staff, notifications and the security log. Notification jobs only ever reach "simulated". There is no upload or messaging request.

## Explicit non-guarantees

The demo does **not** provide MongoDB transactions, leases, unique indexes, real authentication, real document privacy, real message delivery or multi-user consistency. Those are verified separately by the backend replica-set tests. Recruiter or client presentation must keep the interactive simulation apart from that evidence.
