# Join — shared configuration reviews for Flagsmith

Connect an existing Flagsmith instance, select a project's JSON remote configuration, and combine intended edits from people and agents. Independent fields merge. Incompatible values receive an explicit choice. Apply the reviewed document through Flagsmith, or return it to an existing agent/native approval workflow.

Flagsmith stores and serves the configuration and owns publishing permissions and approvals. Join reviews proposed JSON changes; your existing agent or the authorized connector carries the result back to Flagsmith. Your application still uses its own Flagsmith SDK. Installing Join does not install that SDK, create a Flagsmith account, or connect an environment automatically.

## Start

Requires Node 20+ and an existing Flagsmith instance. The room server and CLI have no npm dependencies. Docker is optional for the tool and only required for the separate disposable sample.

From the extracted package directory:

```sh
npm run init
npm start
```

Initialization creates private, gitignored project state and is safe to repeat. Startup resumes that configuration, including its port and authentication.

Or install the local archive into your project:

```sh
npm install /absolute/path/join-flagsmith-1.4.0.tgz
npx --no-install join-room init
npx --no-install join-room serve
```

Open the printed URL. **Connect Flagsmith** with its instance URL and an existing authorized management credential. SDK environment keys are not management credentials. Choose a project, environment and JSON-valued configuration; no IDs, private profile file, application changes or restart are needed in the human flow.

Use **Add edits** to edit generated fields or JSON. Submit the intended changes, inspect the combined result, resolve any disagreement, and **Review & apply**. The confirmation names the exact project, environment, flag and changed values. Native enabled state, targeting and variants are omitted from the partial write and remain under Flagsmith.

Use **Update credential** when a credential expires. Connections retain their target identity; changing an instance URL requires a new connection. Unfinished reviews, contributions, native execution state and verification receipts persist across restart. Activity records submitted operations. Archive/restore controls organize reviews without deleting their records.

## First use and daily work

New browser sessions begin with a first-use explanation and interactive example. `/welcome` always opens it; `/?workspace=1` opens the working review list. The optional practice uses local illustrative JSON and the actual merge engine. It creates no native connection or agent grant, changes no Flagsmith configuration, and clearly labels its example contributors. It can be completed before finding a native management credential. This demonstrates mechanics, not application outcome or a claim of time saved.

The workspace has search and open/verified filters. Saved connections occupy a compact strip; connection administration is secondary to opening reviews. The editor keeps its primary action visible and retains incomplete page-local drafts on close/reopen and revision errors. Reloading the document ends those unsent page-local drafts. Contributor identity settings are advanced detail. Existing saved agents can be selected by name for the optional completion barrier; an agent-first review opens without forcing a human proposal.

Copy a room-specific task through **Connect an agent**. The HTTP API is usable without installing the CLI. Copying grants no access; use an existing authorization or have the owner issue an explicitly scoped workspace key. Sealed/archived reviews offer an inspection task instead of new contribution instructions. The review focuses on one disagreement at a time. The proposal sources lead to the selected result; independent edits remain in a compact retained-changes list. Field descriptions and units supplied by the project travel with portable reviews. The inspection drawer keeps the exact JSON and attribution available. Long competing values stay fully inspectable. Confirmation is tied to its displayed revision/hash and requires a refresh if that review changes while the dialog is open.

## Agents

Recorded project captures can accompany an actual review. An authorized editor or agent attaches a validated `join.visual-context/v1` manifest with:

```sh
join-room visuals ROOM captures.json
```

The regular workspace and interactive exports then use the same captured inputs and exact-hash result images. Captures persist privately alongside the review; attaching them changes no intention, review revision or native configuration. Changed contributor intentions invalidate the old source imagery. A result image is shown as selected only when its configuration hash matches the actual combined result. Captures are provided evidence, not a generated or live application preview.

The manifest names the room and baseline hash, project title, baseline image, optional contributor images (`actorId`) and result images. Each entry needs `documentHash`, `caption` and either a relative PNG/JPEG/WebP file or embedded `src`. Keep each image below200KB and the combined embedded data below700KB. Optional `at` and normalized `focus:{x,y,width,height}` preserve capture time and the relevant image region. Source image hashes must match the contributor's actual submitted document. Server uploads accept embedded images only; they never read a caller-supplied server path.

Manual users can import an embedded capture bundle under **Workspace controls → Import project views**. `GET /api/rooms/ROOM/visuals` returns the attached bundle for authorized readers; `POST` requires editor access and the current `revision`. This adds no permission to publish. Ordinary reviews work without captures.

An owner can issue a revocable key through **Agent access**. Permissions are workspace-wide: viewer, editor, publisher or administrator. Non-admin keys have an assigned contributor ID; the server binds submissions to that identity. Native credentials remain on the server. A trusted local workspace does not require a key unless a workspace password is configured.

```sh
export JOIN_URL=http://localhost:4331
export JOIN_KEY=YOUR_OWNER_ISSUED_KEY
join-room doctor
join-room connections
join-room projects CONNECTION_ID
join-room environments CONNECTION_ID PROJECT_ID
join-room flags CONNECTION_ID PROJECT_ID ENVIRONMENT_ID
```

Create one shared room for the contributors working on the same change:

```json
{
  "title": "Review retrieval configuration",
  "target": {
    "connection": "CONNECTION_ID",
    "project": 1,
    "environment": 2,
    "flag": "retrieval_configuration"
  },
  "expectedActors": ["indexer", "reliability"],
  "delivery": "agent"
}
```

Each discovered configuration includes a ready-to-use `target` object. The target IDs come from discovery; the flag accepts its name or ID. `expectedActors` is optional; when declared, all must submit. `delivery` is `agent` or `native`.

```sh
join-room create room.json
join-room snapshot ROOM
join-room propose ROOM intended.json
join-room inspect ROOM
```

`snapshot.sourceSnapshot` is the source recorded for this review; `verifiedSnapshot` records the last verified outcome, not a continuous live view. Use `verify` for fresh native read-back. Start each independent intention from `snapshot.base`, preserving its unrelated fields. `propose` computes the intended patch against that shared baseline and uses the key's assigned identity. A trusted local caller must provide a distinct stable actor ID as the last argument or set `JOIN_ACTOR`; the CLI refuses an unspecified identity instead of sharing a default contributor. `JOIN_NAME` and `JOIN_REASON` supply display context. Repeating the same intention is idempotent. Revising the same contributor updates its proposal without removing others.

`submit ROOM proposal.json` supports explicit operations:

```json
{
  "actor": {"id": "indexer", "name": "Indexer"},
  "summary": "Use the evaluated candidate count.",
  "changes": [{"op": "replace", "path": "/retrieval/top_k", "value": 12}],
  "idempotencyKey": "indexer-task-1"
}
```

Amend explicit submissions using `replace:true` and the current `revision`. A scoped agent must use its assigned actor ID; its stored key name supplies attribution. Human field/JSON editing uses the same intention and merge mechanism.

If existing authorization and policy determine a conflict, resolve it using a choice from `inspect`:

```json
{"revision": 2, "path": "/retrieval/top_k", "choice": "CHOICE_ID"}
```

```sh
join-room resolve ROOM decision.json
```

Otherwise give the human the review URL. Do not invent a business preference. Use the new returned revision after each mutation.

For native application, an already-authorized publisher supplies the inspected revision and merged hash:

```json
{"revision": 3, "sha256": "HASH_FROM_INSPECT"}
```

```sh
join-room apply ROOM approval.json
join-room verify ROOM
```

For an existing agent/native workflow:

```sh
join-room prepare ROOM revision.json
join-room await ROOM
```

`revision.json` contains `{"revision":3}`. `await` returns the exact document, target identity, source hash and result hash after preparation. It waits up to ten minutes; `JOIN_WAIT_MS` changes that bound. Exit2 means waiting or native approval required. Errors are JSON on stderr with nonzero exit codes. `JOIN_REQUEST_MS` bounds each CLI request. `status`, `snapshot` and `inspect` let an agent resume without starting another room. Inspect actual status after a transport failure before retrying execution.

An administrator can configure a connection with `join-room connect private-connection.json`, containing `{name,base,authScheme,token}`. Native credential types are `Token`, `Api-Key` or a server-supported `Bearer`; connection validation confirms accessible projects. Supply an existing connection `id` to rotate its credential without changing its instance URL. Keep these files private.

## Native execution and compatibility

The native integration is verified against stock self-hosted Flagsmith 2.295.2. It uses the [native partial-update endpoint](https://docs.flagsmith.com/managing-flags/updating-flags), which Flagsmith currently marks experimental. Other releases and deployment-specific authentication need their own compatibility check.

Only the JSON environment-default remote value is submitted. Native permissions and approval gates remain authoritative. If Flagsmith requires Change Requests, the tool prepares a native handoff with exact JSON and a dashboard link. Complete the existing [native approval workflow](https://docs.flagsmith.com/administration-and-security/governance-and-compliance/change-requests), then use **Verify published result**. It never falls back to legacy writes after a workflow refusal. Automatic native Change Request creation/approval is not implemented or claimed.

Source is re-read before preparation and immediately before an apply. A changed source reopens review without writing. Native execution is serialized per target inside this coordinator. Repeating a completed apply returns its stored verified receipt without another write. Use `verify` for fresh native read-back; a stored receipt describes its recorded timestamp. An interrupted operation requires read-back and fresh review if its outcome cannot be established. Verification records what matched at its timestamp; it is not continuous runtime monitoring.

Flagsmith's endpoint does not accept the room's hash as an atomic precondition. Writers outside the shared room—including another coordinator—can still race. Use native controls and an agreed coordination path. The tool does not promise a global lock or compare-and-swap.

## Access and deployment

Default: one trusted local workspace on loopback. For a password-protected workspace, set a password with at least 12 characters before starting:

```sh
JOIN_PASSWORD=YOUR_PRIVATE_PASSWORD npm start
```

Browser sessions use HttpOnly cookies. Agent keys are hashed at rest, permission-scoped and revocable. Native credentials and room data are private files in `JOIN_DATA_DIR` (default `.flaggrid/rooms/`); back up that directory securely. One process owns a data directory. This is a single-owner workspace with delegated agent capabilities, not enterprise SSO or per-project multi-tenancy.

A container deployment is included:

```sh
cp rooms/deploy/env.example .env
# Set JOIN_PASSWORD and the intended JOIN_PUBLIC_URL in .env.
docker compose -f rooms/deploy/compose.yaml up --build -d
```

Use the standalone `docker-compose` command if that is your installed Compose CLI. The supplied configuration binds the published port to loopback and persists `/data`. For remote access, use your HTTPS reverse proxy, preserve the public Host header, set `JOIN_PUBLIC_URL` to that HTTPS origin and supply `JOIN_PASSWORD`. `JOIN_HOST=0.0.0.0` requires authentication and a valid public origin; HTTP is allowed only for a loopback public URL used by local containers. Use the native API's container-network address when connecting from a container; supply a separate dashboard URL when browsers use a different address.

`PORT` and `JOIN_DATA_DIR` select an isolated local process. `JOIN_PROFILE` still accepts the earlier single-target private profile for existing integrations, but dynamic UI connections are the default. The sample is disabled by default; `npm run rooms:demo` explicitly starts/reuses the separate localhost:8004 fixture. Its contributors are scripts and its flags are disposable.

## Data and API boundaries

- Supported: one JSON-string environment-default value per review; objects merge recursively; arrays are atomic; add/replace/remove operations and root JSON values are accepted.
- Limits: 5,000 values, 30 levels, 100 operations per contributor and 12 contributors per room. Requests are capped at 1 MB. The field editor displays up to 160 fields; JSON mode handles the complete allowed document.
- Structural merging does not validate application-specific invariants. Continue application tests and existing policy checks.
- Targeting, native enabled state, variants, identity overrides, ordinary non-JSON flags and experiments remain in Flagsmith.
- Configuration keys reserved for unsafe prototype mutation are rejected. Unreadable room files are preserved and isolated; the UI reports the degraded record count.
- Archiving preserves the receipt and does not revoke a document already retrieved by an external caller.

Discovery: `GET /api/connections`, `/api/connections/ID/projects`, `/environments?project=ID`, `/flags?project=ID&environment=ID`.

Reviews: `POST /api/rooms`; `GET /api/rooms/ROOM`; `POST` its `/proposals`, `/resolve`, `/prepare`, `/apply`, `/refresh`, `/verify`, `/archive` or `/restore`; `GET /result`. Apply requires `{revision,sha256}`. Resolve requires `{revision,path,choice}`. Archive/restore requires the current revision. Connections and key management require administrator access; native apply requires publisher access.

`GET /api/me` supplies role and assigned contributor identity; `/api/status` describes the running workspace. `/agent-guide` serves this guide. No native token or environment key is returned in room/discovery responses.

## Build and checks

```sh
node rooms/package.mjs /absolute/output-directory
node --test rooms/test/*.test.mjs
```

The archive has no dependencies or peer dependencies and includes its rebuild script, licenses, fonts, deploy files and contract tests. Real native, browser SDK, installed-consumer and independent-agent evidence is recorded separately. Those verify bounded behavior; recurring demand, comparative preference, user acceptance of polish and hackathon ranking require evidence beyond implementation.

### Correcting an intention

Submitting a revised document through `propose` replaces only your contributor’s intention. Return it to the room baseline to retract your earlier edits. Your explicit “no changes proposed” acknowledgment still satisfies your declared contributor slot; other contributors stay intact and earlier decisions need review again. A declared contributor can submit the unchanged baseline on its first turn too. In the human editor, **Reset my proposal**, then **Update your proposal**, does the same. When the reviewed document is already native, application verifies the existing result and issues no write.

### Verification scope

Visible configurations require both native management and public environment SDK read-back. Server-key-only flags and disabled defaults hidden by native project/environment policy are verified through management read-back with `sdk:false`, `sdkStatus:"not_applicable"` and an explicit reason. The UI shows that scope before application and in the receipt. A nullable environment hide-disabled setting inherits its project policy; an explicit environment value overrides it. Scope is re-read during verification. This does not claim server-key SDK, identity targeting or fleet propagation verification. A missing/mismatched SDK result on a normally visible target remains a verification failure; retry verification after recovery instead of publishing again.

### External handoff identity

The prepared result retains the connection ID, full `apiBase` (including a deployment path prefix), `nativeURL`, approval requirement and initial SDK verification scope. Tokens and environment API keys stay private. An external publisher uses its existing authorized native setup to resolve the environment ID; two deployments on one origin remain distinct. The source hash is a fresh-read guard, not an atomic native precondition.

### Portable review receipt

**Export review receipt** downloads a self-contained HTML record or the same JSON schema agents receive through `join-room receipt ROOM` and `GET /api/rooms/ROOM/receipt`. HTML opens without the running workspace and embeds the JSON in `#join-review-data`. It includes baseline/result, contributor intentions, competing values, selected decisions, hashes and recorded native/SDK verification scope. Configuration values are included; native connection credentials and workspace keys are excluded.

A draft labels unresolved decisions and pending contributors. Practice remains explicitly local. Verification describes its recorded timestamp; it is not continuous monitoring, a signature, an application check or a native approval. Use **Check native value** on a completed review, or `verify` through the CLI/API, for a fresh read. Keep native approvals in Flagsmith.

The data directory supports one owning process/container. Crash recovery handles a retained self-PID lock and prevents a concurrent second owner in the same Node process; it does not provide a distributed shared-volume lock. Failed configuration writes preserve committed credential/key state. Corrupt private connection/key files fail startup without discarding them. Preserve and restore the private directory from your secure backup.

Prepared/received handoffs provide **Copy handoff task**, including exact `await`/result retrieval and existing native authorization boundaries. Verified/archived/practice records provide inspection instructions. `doctor` reports the effective assigned-key or `JOIN_ACTOR` identity and its source; a configured local identity does not require choosing another.

Prepared API results derive their next action from current scope/state, including legacy saved records: local/practice results never suggest native publication; verified results direct fresh read-back; observed writes direct verification rather than another write. Field metadata requires valid, non-reserved JSON Pointer paths and text labels/descriptions/units/types. Generated field maps for valid large configurations remain readable on restart.

### JSON precision and hashes

Native JSON, request/file input and editor numbers must round-trip through JavaScript JSON without numeric loss. High-precision integer/decimal tokens, underflow and negative zero are refused before a write; string identifiers stay intact. Use another coordination path if your application requires unsupported numeric values. Disabled configurations report their actual unsupported reason in discovery.

`sha256` identifies canonical result JSON, not the bytes of a pretty-printed download. Use the fingerprint returned by `inspect`/the API for execution. For an independent Node check, import `hash` from `join-flagsmith/merge`; it sorts object keys recursively, preserves array order and uses JSON string/number serialization. The fingerprint is not a signature or native atomic precondition.


## Agent-led setup and portable interaction

The bundled [project skill](skills/flagsmith-project/SKILL.md) starts with the actual project and official native Flagsmith setup. It recommends Join only for a task that benefits from preserved JSON intentions/review; a basic install does not require Join. A tool-capable agent can initialize and operate the backend; the manual UI remains available.

```sh
join-room artifact ROOM review.html
join-room portable ROOM > review.json
join-room resume decision.json
```

`artifact` exports an interactive fragment containing the actual merge engine and public review data. It needs no network connection to inspect or choose values. In a compatible conversation host it can request agent continuation; standalone hosts use a copied task or exported decision. This is not native execution inside a browser sandbox. `resume` rechecks current native source and exact saved revision, validates actual choices and recomputed result/hash, and saves decisions atomically. It does not grant publishing permission, prepare automatically or bypass native approvals. A fresh `prepare`/`await` or authorized `apply` continues the existing task. Source changes, sealed/archived reviews and altered result bundles are refused. Local choices do not imply publication.

The manual export drawer includes an interactive HTML download, alongside static receipt HTML/JSON. A portable receipt is a record; an interactive review supports actual choices. Exported files include configuration values/authored text and exclude native management credentials.

## Optional Supabase Free backend

Local use requires no Supabase account. For private portable review/decision storage across authorized agent sessions, see [Supabase setup](deploy/SUPABASE.md) and the owner-only RLS migration. This backend stores private immutable review/decision bundles; it does not host the Node coordinator, proxy native credentials, grant permissions or automatically make localhost reachable on a phone. A configured user account is required; no service-role key or paid tier is used by the client.

```sh
join-room cloud configure supabase-project.json
join-room cloud login existing-account.json
join-room cloud put review review.json
join-room cloud list
join-room cloud get BUNDLE_ID
join-room cloud logout
```

The project file contains `{url,publishableKey}`. The login file contains an existing application account's `{email,password}`; keep it private and delete it after login when appropriate. The CLI stores its access and rotating refresh tokens in gitignored `.join/cloud-session.json` with mode0600, never in exported bundles or command output. A current user JWT may instead be supplied through `JOIN_SUPABASE_ACCESS_TOKEN`. Expired access tokens refresh through the existing authorized session; rejected refresh credentials produce a sign-in requirement. Logout clears local session data even if the provider is unreachable. Apply the migration and enable the intended Auth provider in the user's own free project before use.

An agent still needs command/HTTP capability and access to its own local service; untested model/client brands are not certified compatible. The artifact has a network-free review boundary and agent-mediated continuation, not a universal browser execution environment.


An already-authorized agent can automate optional managed setup without making the human enter database passwords:

```sh
join-room cloud setup --org ORG_ID --free-plan-confirmed
```

This uses the official authenticated Supabase CLI, an organization whose Free plan the operator has actually verified, and a private idempotent setup journal. It generates database and dedicated application-owner credentials privately, links the owned project, applies the RLS migration, verifies real Auth/private read-write/anonymous denial and saves the agent session. Repeating setup reuses the saved project and owner; an uncertain creation is not blindly retried. It does not authorize billing upgrades, touch unrelated projects, grant public access or upload native project values as a setup probe. Manual configuration/sign-in remains available. Supabase account/CLI authorization must already exist; the tool cannot grant itself provider access.


## Agent-led temporary phone review

For a shared JSON task that benefits from an explicit human choice, the working agent can expose **one authorized review** through the [temporary HTTPS helper](deploy/ANYWHERE.md). The human opens its link, chooses and continues; they do not run CLI commands. A private waiter notifies the existing agent after the real CLI accepts the revision/hash-bound decision. That agent prepares/retrieves the result and applies native configuration only under its existing explicit authorization and Flagsmith gates. The browser polls only after submission and refreshes to the actual recorded result. A local JSON result is labeled local and never implies native verification.

Keep the local workspace, single-review origin, HTTPS tunnel and working agent available. Links expire after one hour by default, are capability scoped, and grant inspection/choice access to anyone holding them. The main trusted-local workspace must never be tunneled. The helper is temporary engineering hosting without a permanent URL or uptime guarantee. Browser and actual iOS Safari simulator checks have exercised choice → agent continuation → refreshed local result; **physical-phone operation remains untested**. The simulator trial used controlled local JSON, not a user's application or a fresh native publication. Supabase bundle storage does not remove these availability requirements.
