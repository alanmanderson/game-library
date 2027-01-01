# Duet

A mobile-first, private two-player word game based on **Codenames Duet**.
Open it on two phones, create a room, and share its six-character code. No accounts.
The interface, illustrations, and common-word selection are original.

## Run locally

Use Node.js 22.13 or newer (Node 24 LTS recommended).

```sh
npm ci
npm run dev
```

Open `http://localhost:3000`. To use phones on the same Wi-Fi, open
`http://YOUR_COMPUTER_LAN_IP:3000` on each phone. The server listens on all network
interfaces by default. An invite link uses the address you opened, so create the
room using your LAN address rather than `localhost` when inviting a phone.

```sh
npm run check
npm test
npm run build
NODE_ENV=production npm start
npm run test:e2e
```

The browser suite starts its own production server on port 3100 and uses isolated
mobile browser contexts. Install its browser once with `npx playwright install chromium`
if Playwright reports that Chromium is missing.

## Play

- Create a room, send the code or invite link, and choose who gives the first clue.
- Each player receives only their own private key. Its green words are targets for
  their **partner**, not for themselves. Switch to Field board to guess.
- A clue is one word and a number. At least one guess is required; guesses are
  unlimited, including guesses based on earlier clues. Zero clues are supported.
- Tap a word and confirm. Green agents are found for both players; bystander marks
  apply only to the person who guessed. An assassin immediately ends the game.
- Found agents show a checkmarked **YOU** or **PARTNER** badge. Your secret key
  keeps each tile's original agent, bystander, or assassin color and icon after
  it is found. Attribution is recovered from saved history for existing rooms too.
- Use the **Aa** button for larger, three-column cards on small phones. The
  standard field/key layout is five by five, and card order stays the same.
- Normal turns use one timer token. After the final token, sudden death allows
  guesses but no new clues. Any wrong guess loses.
- Once one key's agents are all found, the app automatically routes future clues
  to the other player. Optional permanent passing is also supported.
- Both players must agree to a rematch. Finished games reveal both keys.
- Standard (9 turns), Relaxed (11), Challenge (8 turns / 3 bystander tokens), and
  custom missions (1–11 turns, 0–T bystander tokens) are available.
- **City mission** lets you practice a named mission with its official time and
  bystander budgets. **Play a mission campaign** starts in Prague and unlocks
  connected cities as you win. Sudden-death victories count; completed cities
  can be replayed.
- Save the **eight-character campaign code** to resume shared progress from
  the lobby of any new room. It is separate from the six-character room code
  and does not grant access to a private seat. Your last campaign code is
  remembered locally when browser storage is available; completion records
  are stored on the server.
- The compact gameplay screen keeps both token budgets and the active clue
  above the board. Turn actions are directly below; **Previous clues** opens
  the log, and mission explanations/key legends are in a collapsed section.
- The mission log preserves every clue and guess. Phone refreshes, disconnections,
  and server restarts preserve seats and progress.

### Rules sources and deliberate choices

The authoritative engine follows the
[current CGE English rules](https://filemanager.czechgames.com/storage/files/codenames-duet/rules/codenames-duet-rules-en.pdf)
and the
[2017 CGE rules for custom mission tokens](https://filemanager.czechgames.com/storage/files/codenames-duet-2017/rules/codenames-duet-rules-en.pdf).
The 26 city budgets and connections follow the
[official printable mission pad](https://filemanager.czechgames.com/storage/files/codenames-duet-2017/other-downloads/maps/codenames-duet-maps-print-en.pdf).
This uses Bangkok 7/7 as printed on the map, rather than Jakarta in some rules text.
The original game and name belong to their respective owners. This is an unofficial
family adaptation, not affiliated with Czech Games Edition.

Each key has 9 agents, 13 bystanders, and 3 assassins. The paired-key matrix is
`[[3,5,1],[5,7,1],[1,1,1]]` in agent/bystander/assassin order, yielding 15 unique
agents. Colors and partial remaining counts from the other key are not sent to
the player, even though they could be hidden in the UI.

Custom missions use bystander tokens for mistakes; once exhausted, a mistake
costs two safe tokens. With only one safe token left, it loses immediately. Safe
ends consume safe tokens first.

The app rejects exact uncovered board-word clues and multiword clues. Players
adjudicate meaning, inflections, compound-word parts, and any agreed clue
conventions. There is no automatic invalid-clue penalty because its interaction
with the last token and custom token types needs a house ruling. Clues already
sent cannot be edited, and guesses cannot be undone.

Winning score: `3 × unused tokens + safely spent tokens − sudden-death penalty`.
The winning normal turn costs a token, counted as a safe end for scoring. The
same formula is used for custom missions; compare only like missions. If both
players permanently pass, the app enters sudden death. The printed map artwork
is not reproduced; cities and connections are presented as an accessible list.

## Architecture and privacy

React + TypeScript + Vite serve the interface; Express + Socket.IO run an
authoritative game server. SQLite persists state after every accepted action.
Every action checks the actor, phase, and board revision. Rejected or stale
actions cannot partially mutate the room.

Room codes are random, and each seat gets a separate random 256-bit reconnect
token. Only its hash is stored server-side. The token stays in browser storage,
never in invite URLs. A room code alone cannot reclaim an occupied seat. Clearing
browser storage loses that seat; start a new room if needed.

Room state, names, history, and private keys are stored in `data/duet.sqlite`
(gitignored). Rooms expire after 30 days without activity. There is no analytics
or third-party browser request: fonts and graphics are served locally. Unexpected
server errors can be sent to the game library's internal logging service; private
keys, clues, player names, and reconnect tokens are never included. Room codes
are invitations, not accounts; share them privately.

Campaign records live in a separate SQLite table and do not expire when their
rooms do. Each record contains only its code and completed city IDs, not names,
keys, or seat credentials. A winning room and its campaign completion are saved
in one transaction. Repeated saves and victories from other rooms merge without
duplicating or overwriting completed cities. Knowing the campaign code allows
resuming its shared progression, not entering an occupied room.

The deployment is intentionally **single instance**. Do not scale out with this
SQLite/presence design. Scaling would require shared durable state, transactional
room actions, and a Socket.IO adapter.

Environment variables:

| Variable              | Default              | Purpose                                            |
| --------------------- | -------------------- | -------------------------------------------------- |
| `PORT`                | `3000`               | HTTP and WebSocket port                            |
| `HOST`                | `0.0.0.0`            | Listen interface                                   |
| `NODE_ENV`            | development          | Use `production` for the built site                |
| `DATABASE_PATH`       | `./data/duet.sqlite` | Durable SQLite file                                |
| `PUBLIC_ORIGIN`       | request host         | Optional exact public origin for socket handshakes |
| `LOG_SERVICE_URL`     | disabled             | Internal game-library error-ingestion endpoint     |
| `LOG_SERVICE_API_KEY` | unset                | Internal logging authentication                    |
| `GIT_SHA`             | `development`        | Build identifier exposed by `/api/version`         |

`GET /health` is the readiness endpoint.

## Quality Control agent

The repository-root `.github/agents/duet-quality-control.agent.md` defines a reusable playtesting specialist.
Its job is to play both seats in separate phone browser contexts, verify private
payloads and reconnects, and report reproducible rules or usability issues. Engine
and network regression tests live in `tests/`; browser playtests live in `tests/e2e/`.

## Graphics and fonts

[Lucide icons](https://lucide.dev/license) are open-source (ISC, with Feather-derived
icons under MIT). The dossier illustrations, app icon, and card treatments are
original SVG/CSS. DM Sans and Manrope are bundled locally through Fontsource under
the SIL Open Font License. See `public/THIRD_PARTY_NOTICES.txt` and `public/licenses/`.

## Existing Azure VM deployment

The `duet` service in the root `infra/docker-compose.yml` runs on the existing
game-library VM, without a new hosting plan. Caddy provides HTTPS and WebSocket
proxying at `https://duet.games.alanmanderson.com`. The service exposes no host
ports. The `duet_data` named volume persists SQLite across container updates.

From the root repository's `infra/` directory on the VM:

```sh
docker compose build duet
docker compose up -d --no-deps duet
docker compose exec -T caddy sh -c 'cat > /tmp/Caddyfile.next' < Caddyfile
docker compose exec -T caddy caddy validate --config /tmp/Caddyfile.next --adapter caddyfile
docker compose exec -T caddy sh -c 'cat /tmp/Caddyfile.next > /etc/caddy/Caddyfile'
docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile
```

The deploy workflow also supports a manual dispatch with `services=duet` on a
reviewed branch. It rebuilds only this game. Check `/health`, `/api/version`, and
two independent phone sessions after deploying. Do not remove `duet_data` on an
update; use an SQLite-consistent backup if copying an active database.
