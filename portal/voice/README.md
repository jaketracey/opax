# Opax voice browser client

`node voice/build.mjs` (from `portal/`) builds the small `/voice.js` module,
lazy ElevenLabs SDK chunks, and content-addressed self-hosted audio worklets.

The homepage and Ask launch the voice panel in the bottom right. The chat
composer opens it in the dock or on the chat page. Each page shares a single
lazy voice client and restores focus to the control that opened it.

Opening the chat mic previews the panel and fetches `/api/voice/status`.
The explicit voice buttons on the homepage and Ask request a call after the
status check. A signed-out visitor sees sign-in, and taking over an existing
call requires a second click. Closing the panel cancels a pending start.
No transcript, signed URL, account identifier or audio is persisted in browser
storage or emitted to analytics. Transcript DOM uses text nodes and allows only
same-origin published Opax record links.

The backend owns the ten-minute lifetime allowance and session reconciliation.
The browser timer is a display and extra stop guard, never billing authority.
`start.expires_at` is a short reservation expiry, not the live call's deadline.

## ElevenLabs 1.25.0 compatibility

The build uses guarded exact replacements for four upstream implementation
gaps. A changed upstream match fails the build and requires review:

- Pass an attempt-specific `AbortSignal` through capture and WebSocket setup.
  Capture calls use the local guard instead of replacing any browser API. A
  cancelled pending permission request stops its eventual stream immediately.
- Close successful input/output setup when its parallel counterpart fails.
- Pass the self-hosted resampler path to the output setup as well as input.
- Replace automatic document-wide iOS audio priming with explicit start-button
  priming. Closing or navigating away closes that context.

The public SDK's `Conversation.startSession`, callbacks, `setMicMuted` and
`endSession` still own the conversation. No provider protocol or authentication
logic is replaced. The backend supplies a same-origin proxied WebSocket URL.

`script-src 'self' 'wasm-unsafe-eval'`, `worker-src 'self'`, microphone permission
for self, and explicit same-origin WSS hosts are sufficient. `blob:`, `data:`,
`unsafe-eval`, external SDK scripts and external audio worklet hosts are not
needed. The resampler embeds its Wasm and is loaded only when browser sample
rates require it.

## Browser verification

After a build, run `node voice/check.mjs`. Set `OPAX_PLAYWRIGHT_MODULE` to an
installed Playwright module if it is not on the normal import path. The check
starts and stops its own local static server and uses synthetic API responses,
microphone streams and sockets. It never calls a paid provider or real account.
Its harness page mounts the client the way `app.js` does, from a trigger button.

It covers Chromium and WebKit at 320, 390, 768 and 1440 pixels (667-pixel mobile
height), opening focus and Escape, lazy loading, signed-out/disabled/exhausted
states, transcripts and safe source links, mute/end, reservation and connection
cancellation, denied permission, navigation/background/offline teardown and
allowance exhaustion. It also runs the actual bundled SDK with self-hosted Wasm
worklets under the required CSP, including delayed mic permission, delayed
socket metadata, partial audio setup failure and immediate track release.

### Staging browser verification, 9 September 2026

The shipped client was exercised against staging deployment `015601b1` in
Chromium at 390 × 667, using a separate synthetic account and synthetic
microphone. The real provider returned conversation metadata, its greeting
transcript and two audio events; the browser audio element was actively
playing. Start returned 201. End stopped both microphone tracks, removed the
audio element and closed the socket. Finish and the following status request
returned 200 with no active session. The synthetic account's remaining
allowance reconciled from 90 to 88 seconds. There were no CSP violations or
uncaught browser errors. The browser context was fully closed before account
cleanup. No email was sent.

## Agent prompt, opening message and tools (`agent-config.json`, `agent-sync.mjs`)

The ElevenLabs agent's prompt and its nine webhook tools are kept in
`agent-config.json`. `{{origin}}` becomes the agent's OPAX origin (from the
`agents` table) and `{{voice_tool_secret_id}}` the provider secret that holds
`VOICE_TOOL_SECRET`. The sync script only reads the provider until `--apply`.

The sync owns two prompt settings in addition to the instructions. It enables
[parallel tool calls](https://elevenlabs.io/docs/changelog/2026/9/21) on supported models
and allows up to 1,024 output tokens so a ten-item ranking can finish. Independent
searches can run together. A follow-up that needs an identifier waits for the
first result. Sync and restore both check the settings on read-back.

The `query_register` webhook shares the public MCP handlers for 33 searches
and record readers. It accepts a register name and optional JSON filters.
Omitting filters returns the public guide. A live session and the existing
voice webhook secret are required. Results include source links and may
contain excerpts. Use the reported totals, coverage and continuation fields.
For contract subjects, use register `contracts` and filters such as
`{"view":"analysis","query":"DXP or CMS","limit":10}`. This searches federal
notice titles and descriptions. It combines alternatives before counting
unique contract IDs, excludes notices missing a buyer or positive value and
returns both per-agency and per-contract means. The limit applies to examples
only. Optional `financial_year` selects contract start dates. Above 3,000
candidates the tool asks for a narrower search. CMS expands to explicit
content management terms to avoid matching unrelated legal and casework records.
A successful supplier is evidence of an award. A count of bidders needs
separate evidence that explicitly reports participation.

For [ElevenLabs simulations](https://elevenlabs.io/docs/eleven-agents/customization/agent-testing),
mock the tools and check the **first substantive answer** in the transcript.
A test can pass after the simulated caller asks a second time.

- Return eight awards totalling $200,000 across two buyers. Expect $100,000
  per agency for “average agency contract value” and $25,000 per contract for
  “average size of an individual contract”. For a comparison check that the
  agent requested each subject separately and labelled each result.
- Return ten ranked awards. Ask for ten with buyers, suppliers and amounts.
  Check all ten rows before the caller speaks again.
- Ask how many others bid. Six distinct bidders including one winner gives
  five others. Six proposals alone leave the bidder count unknown.

The generic search also accepts `bill_text` and `page`. For a long record,
pass the returned `next_text_offset` to `read_record` as `text_offset`.

Follow the staging-only setup and cleanup steps in `test/voice-staging-smoke.mjs`.
Pass `--register` or `--speech` to its run step for a real provider check
of an electorate lookup or an original Hansard quote. Each sends a typed
question over a voice session and checks audio, tool use and the reply.
Without either flag the script exercises the call replacement races.

`first_message` in the same file is the opening message the agent speaks when a
call connects (`conversation_config.agent.first_message` at the provider). It
carries a greeting and one short opening question. The panel identifies the AI provider.
The dry run prints the live and the configured wording when they differ;
`--apply` sends it and checks it on read-back. When it is the only difference,
the agent update carries `first_message` alone (no prompt object, prompt text or
`tool_ids`); when the prompt or tools differ too, it goes with them. A restore
puts the backed-up wording back, and its dry run prints the live and the
backed-up wording: every backup holds the opening message as it was then, so
restoring one made before the notice sentence takes the sentence off again.
An agent with no opening message at all leaves none in its backup; the dry run
says so, because the script could not then take a new one off. A language preset with its own opening message is
named in the plan and not changed.

```sh
cd portal
export ELEVENLABS_API_KEY=...      # never printed by the script
npm run voice:agent -- --agent <agent_id>            # dry run: the plan, nothing changed
npm run voice:agent -- --agent <agent_id> --apply    # back up, then apply, then re-check
```

`--apply` runs in this order:

1. It reads the agent, its attached tools, and workspace tools with a configured
   name.
2. It saves all of that to
   `~/.cache/opax/voice-agent-backups/<agent_id>-<time>.json` (mode 600, outside
   the repository; `--backup-dir` or `OPAX_VOICE_BACKUP_DIR` to change). It
   prints the path, never the contents.
3. It creates or updates the tools. A configured tool matches an attached tool
   with its name first, then a workspace tool with its name and this
   environment's URL. Staging and production tools share names, never URLs, so a
   re-run after a half-finished apply reuses the tool it created.
4. One agent update sets the prompt and attaches the tools. If that update
   fails, the script lists the tools it created (not attached) and updated, and
   the agent is unchanged. The update carries `tool_ids` and never the
   deprecated inline `prompt.tools`: ElevenLabs refuses a body with both
   (`400 both_tools_and_tool_ids_provided`, staging 13 November 2026) and its
   [agent tools deprecation guide](https://elevenlabs.io/docs/eleven-agents/customization/tools/agent-tools-deprecation)
   says POST and PATCH reject any request carrying `prompt.tools`, so the key
   is left out rather than sent as an empty list. Inline
   entries the agent also has as tool ids or built-in tools are left alone; a
   configured name is replaced by its tool id; any other inline entry would be
   dropped, so the plan raises a PROBLEM and `--apply` is refused until it is
   attached in the dashboard.
5. It reads the agent back (prompt compared with whitespace normalised), then
   runs the dry run again and exits non-zero unless every tool is `same` and
   attached and the prompt is unchanged.

The plan raises a PROBLEM, and `--apply` is refused before any backup or
write, when an attached tool of a configured name posts to another origin: it
may be the other environment's tool, and updating it would repoint that agent
too. The tool secret is only ever taken from tools that post to this
environment's origin.

To undo, restore from the backup the apply printed. It is a dry run without
`--apply`, and it backs up the current state first:

```sh
npm run voice:agent -- --agent <agent_id> --restore ~/.cache/opax/voice-agent-backups/<file>.json
npm run voice:agent -- --agent <agent_id> --restore ~/.cache/opax/voice-agent-backups/<file>.json --apply
```

Restore puts back the agent's prompt and `tool_ids` and each saved tool's
config. A backup's `prompt.tools` is not sent, for the same reason. Tools the apply created are detached, not deleted; delete them in the
ElevenLabs dashboard if unwanted.

### Provider fields used, and where they are defined

Checked against the public API reference on 13 November 2026. The tool fields
are `WebhookToolConfig` on
[tools/create](https://elevenlabs.io/docs/api-reference/tools/create) and
[tools/get](https://elevenlabs.io/docs/api-reference/tools/get).

| Field | Values used | Reference |
| --- | --- | --- |
| `tool_config.type`, `name`, `description` | `webhook` | [tools/create](https://elevenlabs.io/docs/api-reference/tools/create) (`WebhookToolConfig`) |
| `response_timeout_secs` | 90 for `ask_opax`, 20 otherwise (allowed 5 to 300, default 20) | [tools/create](https://elevenlabs.io/docs/api-reference/tools/create) |
| `pre_tool_speech` | `force` for `ask_opax`, `off` otherwise (`auto`, `force`, `off`) | [tools/create](https://elevenlabs.io/docs/api-reference/tools/create) |
| `execution_mode` | `immediate` (`immediate`, `post_tool_speech`, `async`) | [tools/create](https://elevenlabs.io/docs/api-reference/tools/create) |
| `tool_call_sound`, `tool_call_sound_behavior` | `typing`, `auto` for `ask_opax` only | [tools/create](https://elevenlabs.io/docs/api-reference/tools/create) |
| `api_schema.url`, `method` | `POST` to `/api/voice/tools/<name>` | [tools/create](https://elevenlabs.io/docs/api-reference/tools/create) (`WebhookToolApiSchemaConfig-Input`) |
| `api_schema.request_headers` | `x-opax-voice-token: {"secret_id": ...}` (`ConvAISecretLocator`) | [tools/get](https://elevenlabs.io/docs/api-reference/tools/get) |
| `request_body_schema` `type`, `description`, `required`, `properties` | object | [tools/create](https://elevenlabs.io/docs/api-reference/tools/create) (`ObjectJsonSchemaProperty-Input`) |
| property `type`, `description`, `dynamic_variable` | `session_id` uses `dynamic_variable: opax_session_id` and no description: only one of description, dynamic_variable, constant_value, is_system_provided and is_omitted may be set | [tools/get](https://elevenlabs.io/docs/api-reference/tools/get) (`LiteralJsonSchemaProperty`) |
| agent `conversation_config.agent.prompt.prompt`, `tool_ids` | prompt text, tool ids | [agents/get](https://elevenlabs.io/docs/api-reference/agents/get), [agents/update](https://elevenlabs.io/docs/api-reference/agents/update) |
| tool list `search`, `page_size`, `cursor` | name prefix search, 100 per page | [tools/list](https://elevenlabs.io/docs/api-reference/tools/list) |
