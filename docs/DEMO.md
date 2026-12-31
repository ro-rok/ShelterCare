# Browser-local synthetic demo

The public demo is a separate static Vite application under `demo/`. It is not a production mode, not a production API client and not evidence of MongoDB transaction behavior.

## Isolation architecture

The demo has its own entry point and Vite configuration:

```bash
npm run demo:build
npm run demo:preview   # local static preview
npm run check:demo     # static isolation scan
```

`demo/dist/` contains static assets only and is ignored by git. It can be hosted as a separate static deployment. For a Vercel static project, use build command `npm run demo:build`, output directory `demo/dist`, and no environment variables. Do not attach the production MongoDB/Cloudinary project variables to that deployment.

The bundle does not import Mongoose, server routes, Cloudinary, Twilio/Meta modules, production cookies or production environment variables. `scripts/check-demo.mjs` fails if production API paths, provider endpoints, server module imports or secret-variable names appear in built assets. The final verification also inspects actual browser network requests.

Isolation is architectural; it is not a client-controlled `demo` flag sent to production routes.

## Adapter boundary

The browser demo does not call production API clients or feature-flag production routes. `demo/src/demo/adapter.ts` is the explicit `BrowserDemoAdapter`: UI events go through that adapter into validated browser-local actions/storage. Production use is the separate `productionDataAdapter` in `lib/client/productionAdapter.ts`, which calls credentialed same-origin API routes. The production adapter is intentionally narrow in Stage 3 and currently covers the dashboard list/read paths actually migrated without undertaking the reserved visual overhaul; the future Opus frontend session should extend that adapter contract rather than reintroduce direct ad hoc production requests.

The two adapters have different backing stores and must not be selected by a client-controlled flag sent to production APIs. Their common contract for the future shared frontend is the workflow vocabulary already demonstrated here: list/read cases, admit, correct demographics, record treatment, transfer, close/reopen, attach/detach documents, inspect audit history, schedule/run simulated notifications, cancel and requeue jobs.

## Browser-local persistence

`demo/src/demo/storage.ts` implements a versioned `localStorage` store:

- schema version `1` under `sheltercare.public-demo.v1`;
- first visit seeds synthetic animals, staff-role state, document metadata and no real personal information;
- changes persist across refreshes;
- Reset demo intentionally clears and reseeds local state;
- malformed JSON, wrong shape and unsupported versions are quarantined under a separate corrupted-data key and enter a visible corrupted-storage state instead of being trusted or merged;
- quota/serialization failures degrade to a clearly labelled temporary session;
- unavailable storage uses a temporary-session fallback;
- state serialization is capped at 1 MiB and large binary files are never stored;
- multi-tab behavior is last-write-wins through the storage event.

Browser data is validated before use, but it remains untrusted visitor-controlled data. It never influences production authorization.

## Simulated roles

One-click role switching supports paravet, doctor and administrator doctor. It is visibly labelled as simulated. The demo mirrors high-level permission outcomes (for example paravets cannot transfer/detach/reopen) but is not the production authorization system.

## Implemented workflows

The demo supports:

- browsing, searching and filtering synthetic cases;
- admission with server-equivalent severity rules;
- audited demographic correction;
- daily treatment observations and history;
- ABC-to-IPD transfer with linked episodes;
- release and administrator-only reopening;
- simulated audit history;
- synthetic image/PDF document association, paravet exclusion from clinical PDFs, and doctor-only reasoned detachment;
- deterministic notification scheduling/worker execution;
- success, retryable failure, permanent failure, uncertainty, cancellation and administrative requeue;
- role switching and reset.

Document fixtures are bundled static synthetic SVG/PDF files plus metadata. There is no Cloudinary request and no real file upload; detached items are no longer linked through the ordinary demo document UI. Notification jobs are deterministic browser-local simulations; there is no messaging-provider request.

## Explicit non-guarantees

The demo does **not** provide MongoDB transactions, leases, unique indexes, real authentication, real document privacy, real message delivery or multi-user consistency. Those guarantees are verified separately in the backend replica-set test suites. Revorks/recruiter presentation must distinguish the interactive simulation from that backend evidence.

## Verification evidence

The static build was exercised with browser automation. Observed network requests were limited to the local preview HTML, JS, CSS and bundled synthetic SVG fixture; there were no production API or external provider requests. The final navigation retained no browser-console errors. Detailed raw evidence is in the Stage 3 deliverables verification directory.
