# Duet

Mobile-first, two-player Codenames Duet adaptation. React/TypeScript/Vite,
Express/Socket.IO, and Node 24's built-in SQLite. No login; two private seats per
room. Read README.md for sourced rules and explicit house interpretations.

## Commands

Run from `apps/duet`:

```sh
npm ci
npm run dev
npm run check
npm test
npm run build
npm run test:e2e
npm run format:check
```

Playwright needs Chromium (`npx playwright install chromium`) and a completed
build. Its server uses port 3100 and test-only storage. Development uses port
3000; the production container uses 8080.

## Structure and invariants

- `server/game.ts`: pure authoritative rules and per-seat redaction. Mutate a
  cloned room only; reject stale revisions, wrong actors, and invalid phases.
- `server/store.ts`: one SQLite database, saved after each accepted action.
- `server/app.ts`: Socket.IO protocol, hashed seat credentials, presence,
  origin checks, rate limiting, and static serving.
- `server/logservice.ts`: buffered unexpected-error reporting to the shared
  logging service; never log credentials, clues, player names, or key cards.
- `shared/types.ts`: public protocol types; never place server secrets here.
- `src/`: responsive UI, reconnect handling, native accessible dialogs.
- `tests/`: rules/network tests; `tests/e2e/`: isolated two-phone playthroughs.

Use an actor's partner key to resolve guesses. Shared found agents are safe on
both sides. Bystander marks are per guesser. Never send an active partner key or
partial partner remaining count. Only finished games expose both keys.

Rooms survive restarts in the named `duet_data` volume. Keep exactly one process
and one replica; SQLite and presence are not designed for scale-out. SQLite keeps
room transitions transactional without adding another shared PostgreSQL schema
or a separate session service for this small family game.

## Deployment

The root Compose service is `duet`, routed by Caddy at
`https://duet.games.alanmanderson.com`. Only Caddy exposes external ports.

Environment: `PORT`, `HOST`, `NODE_ENV`, `DATABASE_PATH`, `PUBLIC_ORIGIN`,
`LOG_SERVICE_URL`, `LOG_SERVICE_API_KEY`, `GIT_SHA`. See README.md for defaults.
`/health` reports readiness; `/api/version` reports the deployed commit.

For QC use `.github/agents/duet-quality-control.agent.md` at the repository root.
Do not use two tabs sharing storage as a substitute for separate player
contexts. Tests must not add production cheat routes or reveal active keys.
