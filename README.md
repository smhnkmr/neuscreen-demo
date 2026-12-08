# neuscreen

> **Demo copy.** This repository is a frozen copy of [neuscreen](https://neuscreen.app) used to demonstrate an AI agent that turns a reported issue into a tested draft pull request. The open issues here are kept open on purpose, pull requests are opened by the agent and are never merged, and nothing in this repository is deployed. The product itself is developed elsewhere.

A screen recorder that produces **AI-readable** recordings.

Most screen recorders give you a video file. neuscreen captures the video *plus* a structured trace of what actually happened in the browser — click targets and their DOM selectors, console output, network calls, DOM mutations, screenshots, and a timestamped transcript of the narration. That trace is exposed over an MCP server, so an AI coding agent can read a bug report as structured context instead of watching a video it can't see.

Record a bug once, hand the agent the link, and it knows which button you clicked, what the console said, and which request 500'd.

## How it fits together

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  Chrome         │     │  Web app         │     │  API server     │
│  extension      │────▶│  (Next.js)       │────▶│  (Express)      │
│                 │     │                  │     │                 │
│ • captures      │     │ • auth (OTP)     │     │ • recordings    │
│   screen +      │     │ • dashboard      │     │ • upload (R2)   │
│   events        │     │ • public viewer  │     │ • transcription │
│ • uploads       │     │                  │     │ • AI summary    │
└─────────────────┘     └──────────────────┘     └────────┬────────┘
                                                          │
                                                 ┌────────▼────────┐
                                                 │  MCP server     │
                                                 │                 │
                                                 │ exposes         │
                                                 │ recordings to   │
                                                 │ AI agents       │
                                                 └─────────────────┘
```

The extension is the recorder — it does screen capture and instruments the page. The web app handles sign-in, the dashboard, and public share pages. The server owns storage, transcription, and summarisation. The MCP server is a thin read-only client that reshapes a recording into agent-consumable context.

## Repo layout

| Path | What it is | Stack |
|---|---|---|
| `apps/extension` | Chrome extension (MV3). Screen capture, DOM/console/network instrumentation, chunked upload. | Vanilla JS |
| `apps/web` | Web app — auth, dashboard, public recording viewer. | Next.js 16, React 19, Tailwind 4 |
| `apps/server` | REST API — recordings, uploads, transcription, summaries. | Express, Drizzle, Postgres |
| `apps/mcp` | MCP server exposing recordings to AI agents. | MCP SDK, stdio transport |

Each app is independently installed and versioned — there is no root workspace file. Run `npm install` inside each app directory you intend to work on.

## External services

The server depends on a few hosted services. You need accounts for the required ones to run it end to end:

| Service | Used for | Required? |
|---|---|---|
| Postgres (Neon) | Primary datastore | Yes |
| Cloudflare R2 | Video and asset storage (S3-compatible) | Yes in production |
| Resend | OTP sign-in emails | Yes |
| Deepgram | Audio transcription | Optional |
| Anthropic | Recording summaries | Optional |
| Sentry / PostHog | Errors and analytics | Optional |

R2 is accessed through the AWS S3 SDK, so any S3-compatible provider should work with the right endpoint — though only R2 is exercised in practice.

## Local setup

**Prerequisites:** Node 20+, a Postgres database, and a Chrome-based browser.

### 1. API server

```bash
cd apps/server
npm install
cp .env.example .env      # fill in DATABASE_URL, JWT_SECRET, RESEND_API_KEY
npm run db:push           # apply the schema
npm run dev               # http://localhost:3001
```

### 2. Web app

```bash
cd apps/web
npm install
cp .env.example .env.local
npm run dev               # http://localhost:3000
```

Leave `NEXT_PUBLIC_EXTENSION_ID` blank for now — you'll get it in the next step.

### 3. Chrome extension

1. Open `chrome://extensions`, enable **Developer mode**.
2. **Load unpacked** → select `apps/extension`.
3. Copy the generated extension ID.
4. Put that ID in `apps/web/.env.local` as `NEXT_PUBLIC_EXTENSION_ID`, and in `apps/server/.env` as `EXTENSION_ID` (the server uses it to allow-list CORS).
5. Restart both dev servers.

The extension points at the hosted web app by default. To aim it at your local one, set `webAppOrigin` in `chrome.storage.local`:

```js
chrome.storage.local.set({ webAppOrigin: 'http://localhost:3000' })
```

### 4. MCP server (optional)

```bash
cd apps/mcp
npm install
cp .env.example .env      # set NEUSCREEN_API_URL to your local server
npm run build
```

Then register it with your MCP client:

```json
{
  "mcpServers": {
    "neuscreen": {
      "command": "node",
      "args": ["/absolute/path/to/apps/mcp/dist/index.js"],
      "env": { "NEUSCREEN_API_URL": "http://localhost:3001" }
    }
  }
}
```

> **Note:** if `NEUSCREEN_API_URL` is unset, the MCP server defaults to `http://localhost:3001`. Set it to `https://neuscreen-api.onrender.com` if you are using the hosted product rather than self-hosting. That is the API host — not `neuscreen.app`, which serves the web app only.

## MCP tools

| Tool | Returns |
|---|---|
| `get_recording_context` | Full context — page info, events, DOM mutations, network calls, transcript |
| `get_recording_screenshots` | Base64 JPEG screenshots with timestamps, evenly sampled |
| `get_recording_events` | The interaction timeline on its own |
| `get_recording_transcript` | Timestamped transcript from the narration |

All four accept either a full recording URL or a bare slug.

## Configuration

Every app ships a `.env.example` documenting its variables. `apps/server/.env.example` is the largest and marks which variables are required in development versus production.

## Contributing

Issues and pull requests are welcome. `apps/server` and `apps/mcp` have Vitest suites (`npm test` in each; no external services or database needed), and CI runs them alongside typecheck and lint. Coverage is still thin — the extension and web app have no automated tests — so please also describe how you verified your change.

Commits must be signed off with `-s` (DCO). See [CONTRIBUTING.md](CONTRIBUTING.md) for the details.

## Security

Found a vulnerability? Please report it privately rather than opening an issue — see [SECURITY.md](SECURITY.md).

## Status

Beta. The hosted version runs at [neuscreen.app](https://www.neuscreen.app). Expect rough edges, particularly around the extension's permission flow on first run.

## License

[Functional Source License 1.1 with an Apache-2.0 future grant](LICENSE) (`FSL-1.1-ALv2`).

**This is source-available, not open source.** It is not OSI-approved, and we'd rather say so plainly than let you find out later.

In practice:

- ✅ Use it at work, self-host it, modify it, build on it
- ✅ Use it for education, research, or client work
- ❌ Use it to launch a product or service that competes with neuscreen

Each release automatically becomes available under the Apache License 2.0 on its **second anniversary**. The clock runs per version, so the codebase opens up on a rolling basis rather than all at once.

The single restriction exists because neuscreen is a live product that funds its own development. Everything short of "host a copy and sell it" is fair game.
