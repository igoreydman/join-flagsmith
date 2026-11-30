# Join for Flagsmith

**Combine first. Then update.**

People and agents can edit separate copies of the same Flagsmith JSON configuration. Join compares their submissions with the shared starting value, preserves compatible changes, and makes disagreements a clear decision before one reviewed value continues through Flagsmith.

[Get v1.4.0](https://raw.githubusercontent.com/igoreydman/join-flagsmith/main/releases/join-flagsmith-1.4.0.tgz) · [Try the interactive explanation](https://join-for-flagsmith.tarpit-ai.chatgpt.site) · [Full guide](rooms/README.md) · [Agent setup skill](rooms/skills/flagsmith-project/SKILL.md)

**Example app settings, shown in Join.** A separate app processes background jobs. Its **worker limit** sets how many jobs that app can run at once. Flagsmith stores these settings; Join reviews proposed edits.

![Join reviewing settings belonging to a separate example app](docs/images/hero-1.4.0.png)

Actual interface capture from a controlled case. The hosted explanation uses a simplified illustrative logging/retry example, with reviewed JSON download and agent/manual setup. It does not connect to your private backend or write to Flagsmith.

## Start in your project

Give your existing coding agent one request:

> Set up Flagsmith in my project and verify it works. Follow https://raw.githubusercontent.com/igoreydman/join-flagsmith/main/rooms/skills/flagsmith-project/SKILL.md. Use Join if separately authored JSON changes need a shared review. Handle the setup and return the useful result.

The agent inspects your project, follows the official SDK setup, uses your existing authorized Flagsmith access, and checks the actual application behavior. Straightforward flag setup can use native Flagsmith alone. Join earns its place when separately authored JSON changes need to be combined or reviewed.

The [bundled skill](rooms/skills/flagsmith-project/SKILL.md) gives the existing agent that workflow. It needs project access, command/package-install capability or equivalent tools, and authorized Flagsmith access. Installing Join creates the review workspace; installing the Flagsmith SDK in your application is a separate step the agent handles when needed.

![Agent setup request in the current interface](docs/images/agent-setup-1.4.0.png)

## What the review preserves

Two contributors edit the example app’s settings from the same starting value: logging off, a limit of four simultaneous background jobs, two retries and a 1.5-second timeout. One enables diagnostic logs and requests a six-job limit. The other requests an eight-job limit, three retries and a two-second timeout. Saving the second whole copy could undo the first contributor’s logging edit. Join keeps the independent edits and presents the competing job limits for review.

**Six and eight are requests for the example app’s job limit. They are not limits on Join or its agents.**

| Configuration | Result |
| --- | --- |
| Structured logging | Keep the first contributor's enabled value |
| Retries and timeout | Keep the second contributor's updates |
| Example app’s worker limit: 6 or 8 jobs at once | Show both authors' requests; choose explicitly |
| Unrelated fields | Preserve the shared value |

The controlled example shows Join keeping independent logging, retry and timeout edits while making the worker-limit disagreement explicit. The reviewed data can be inspected in the workspace or exported as a portable interactive review. [Test method and evidence boundaries](docs/PROBLEM-EVIDENCE.md) are available for optional technical review.

Bring the edited copies into the same review **before** their final whole-value write. Review the collected intentions, resolve the overlap, and continue with one combined result. Contributors can be people, agents, or both.

**Below: Join reviewing the separate example app’s settings.** The worker-limit decision concerns that app’s background jobs.

![Join reviewing the example app’s preserved edits and competing background-job limits](docs/images/shared-review-1.4.0.png)

Flagsmith remains the source of flag evaluation, native permissions and publication approvals. Join adds a field-intention review for JSON values. Native [Change Requests](https://docs.flagsmith.com/administration-and-security/governance-and-compliance/change-requests) may already cover your approval task; keep those controls and your application tests.

## Install and operate it yourself

Requires **Node.js 20+**. Connected use needs an existing authorized Flagsmith instance. The server and CLI have no npm runtime dependencies; Docker is only needed for the optional separate stock Flagsmith sample.

```sh
git clone https://github.com/igoreydman/join-flagsmith.git
cd join-flagsmith
node rooms/agent.mjs init
node rooms/agent.mjs serve
```

Open the URL printed by `serve`. The introduction's **Use in your project** action offers the agent request and manual commands. **Open workspace** opens the working interface.

1. Connect your Flagsmith instance using its URL and an existing authorized management credential. An SDK environment key is a different credential.
2. Select the project, environment and JSON configuration from the discovered targets.
3. Add intended changes using the generated fields or JSON editor. Agents can submit to the same review.
4. Inspect the preserved work, decide competing values and check the outgoing result.
5. Continue through the authorized native workflow or your existing working agent. Native API/SDK verification is shown only when it actually occurs.

Initialization creates a private, Git-ignored `.join/` workspace. Repeating it preserves saved reviews. Local use needs no backend account.

![Equivalent manual installation in the current setup dialog](docs/images/manual-setup-1.4.0.png)

### Use the versioned archive

Download [`join-flagsmith-1.4.0.tgz`](https://raw.githubusercontent.com/igoreydman/join-flagsmith/main/releases/join-flagsmith-1.4.0.tgz), then run in your target project:

```sh
npm install /absolute/path/join-flagsmith-1.4.0.tgz
npx --no-install join-room init
npx --no-install join-room serve
```

The [checksums](releases/SHA256SUMS) identify each archive. Distribution is through GitHub; no npm registry publication is required. Previous archives and the [tagged v1.3.1 release](https://github.com/igoreydman/join-flagsmith/releases/tag/v1.3.1) remain available.

### Agent commands

```sh
npx --no-install join-room --help
npx --no-install join-room doctor
```

An agent can discover targets, submit its complete intended JSON, inspect a review and retrieve the prepared result. Scoped keys assign an actor identity; trusted-local agents use a distinct stable `JOIN_ACTOR`. The [agent guide](rooms/README.md#agents) documents the exact commands and permissions. People can use the interface without running these agent commands.

## Local, shared and portable use

| Route | What runs where | What you need |
| --- | --- | --- |
| Local workspace | Node coordinator and private review files on your computer | Node 20+; authorized Flagsmith access for connected work. Localhost reaches that computer. |
| Shared workspace | Your coordinator behind authenticated HTTPS | An authorized host, explicit public origin, HTTPS and access configuration; see the [deployment guide](rooms/README.md#access-and-deployment). Initialization alone does not provision hosting. |
| Temporary single-review link | An agent-owned loopback review origin behind an authorized HTTPS tunnel | Explicit authorization to share that review's values; origin, tunnel and working agent stay available. See [temporary HTTPS operation](rooms/deploy/ANYWHERE.md). |
| Supabase Free bundle storage | Private owner-isolated exported reviews and decisions | Existing provider authorization and verified Free-plan eligibility. Storage/authentication is separate from coordinator or interface hosting; see [Supabase setup](rooms/deploy/SUPABASE.md). |

The temporary helper exposes one capability-protected review, with no general workspace API or native credentials. Anyone with its link can inspect and return that review's choices. The real CLI checks the revision and hashes; the existing authorized agent continues the work. It never grants the browser native publishing authority. Never tunnel the trusted-local main workspace. Temporary links expire and have no uptime guarantee.

A controlled iOS Safari **simulator** trial exercised choice → agent CLI continuation → automatic local-result refresh. It did not establish physical-phone operation, native publication from the phone, or compatibility with every conversation host. The current mobile screenshot below is a browser viewport capture.

<details>
<summary>Current mobile layout</summary>

<img src="docs/images/hero-mobile-1.4.0.png" alt="Current Join interface at a 390-pixel browser viewport" width="390">

</details>

### Export a review

```sh
npx --no-install join-room artifact ROOM review.html
npx --no-install join-room portable ROOM > review.json
npx --no-install join-room resume decision.json
```

The self-contained artifact carries real review data and merge logic, so it can inspect and choose values offline. A compatible conversation host can return the decision to an agent; otherwise the artifact provides an explicit handoff. Actual host support must be exercised before claiming an inline end-to-end workflow. Exports include configuration values and authored text; share them deliberately. Native credentials remain server-side.

## Verification and scope

The release includes source, contract tests, licensed fonts, deployment examples and the project setup skill. All 90 packaged tests passed on Node20.20.2 and Node25.9.0. Its contract suite covers merge semantics, actual HTTP/CLI decision return, stale/refused/expired reviews, identity, persistence, recovery, exported artifacts and browser asset delivery.

A fresh controlled coding-agent trial integrated the official Node SDK at an existing checkout sample’s decision point and passed native, SDK, browser, server-order and fallback checks in 441 seconds, with existing authorized local access supplied and no human follow-up. Its single Boolean task correctly did not require Join. The original delivered localhost service died when the setup session ended; a supervising agent restarted the unchanged app separately. The bundled skill now requires retaining and reopening live services before returning their URLs. The original run does not establish persistent unassisted delivery.

Recorded controlled native checks used stock self-hosted **Flagsmith 2.295.2**, a single JSON-string environment-default value, native API and environment SDK read-back. A separate controlled local review exercised actual agent retrieval of the prepared result. These are bounded engineering checks; prevalence of the editing problem, customer adoption and unassisted usability are unknown.

- Objects merge by field; arrays are atomic. A structural merge does not establish application invariants, enabled state, variants, targeting or fleet propagation.
- Source is checked before execution. External writers can still race; Join provides no global lock or native compare-and-swap guarantee.
- Native application uses the [experimental partial-update endpoint](https://docs.flagsmith.com/managing-flags/updating-flags). Approval-protected targets receive a native workflow handoff; Join does not bypass approvals.
- A saved verification receipt records its timestamp and exact scope. It is historical evidence, not continuous verification.
- Other Flagsmith versions, agent clients, deployment environments and physical devices need their own compatibility checks.

```sh
node --test rooms/test/*.test.mjs
node rooms/package.mjs /absolute/output-directory
```

The contract suite also requires Git for an ignore-rule check; Git is not a runtime dependency. Optional native/sample integration checks require their documented owned fixtures.

[MIT License](LICENSE). Join is an independent addon for Flagsmith.
