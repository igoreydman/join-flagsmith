# Join for Flagsmith

**Keep independent JSON configuration edits. Review the choices that actually conflict.**

Join runs locally without a backend account. It brings human and agent intentions into one review before a JSON remote configuration reaches Flagsmith. It preserves independent field edits, makes competing values explicit, and returns the reviewed result to an authorized native workflow.

[Get v1.3.3](https://raw.githubusercontent.com/igoreydman/join-flagsmith/main/releases/join-flagsmith-1.3.3.tgz) · [Full user and agent guide](rooms/README.md) · [Project setup skill](rooms/skills/flagsmith-project/SKILL.md)

![Interactive JSON review with independent intentions and explicit choices](docs/images/review-desktop.png)

Actual interactive export, optional Loom treatment, using an owned synthetic review. The controls operate on the same merge engine; this image is a capture, not an embedded interactive artifact.

<details>
<summary>Mobile viewport capture</summary>

<img src="docs/images/review-mobile.png" alt="The same interactive review at a 390-pixel viewport" width="390">

Browser viewport capture only. It does not establish real-device phone access or an inline artifact host.

</details>

Try the [public interactive presentation](https://join-for-flagsmith.tarpit-ai.chatgpt.site) or browse its [editable source](site/README.md). The website explains Join with sample data; use the downloaded tool or your existing agent for a connected review.

## The task it helps with

Two people or agents start from the same JSON value. One enables structured logging and changes worker concurrency. The other changes concurrency, retries and timeout. If each writes its entire JSON string, the second write can restore the first person's logging change to its old value.

In a controlled reproduction against an owned, disposable Flagsmith 2.295.2 flag, both native management and environment SDK read-back confirmed that loss. Join retained the independent logging, retry and timeout edits, and asked for a decision on concurrency.

| Field | First intention | Second intention | Join review |
| --- | --- | --- | --- |
| Structured logging | Enable | Unchanged | Keep enabled |
| Retries / timeout | Unchanged | Update both | Keep both updates |
| Worker concurrency | 6 | 8 | Choose explicitly |
| Unrelated region / metrics | Unchanged | Unchanged | Preserve |

This establishes a reproducible configuration-editing failure mode. Its prevalence, recurrence and customer demand are unknown. It does not imply every Flagsmith workflow loses changes or that Flagsmith is defective.

Flagsmith already provides an approval workflow through [native Change Requests](https://docs.flagsmith.com/administration-and-security/governance-and-compliance/change-requests) on eligible plans. Use native controls when they solve your task. Join's added role is preserving separately authored field intentions in one JSON review; it does not replace native permissions or approvals.

## Start with your existing agent

For a project that simply needs Flagsmith, native SDK setup may be all you need. Give a tool-capable coding agent this one prompt:

> I have a project and want to try Flagsmith. Set it up and install it for the project. Are there any tools that make it easier to use or are recommended? Follow https://raw.githubusercontent.com/igoreydman/join-flagsmith/main/rooms/skills/flagsmith-project/SKILL.md. Start from this project and the official native setup. Use my existing authorized instance when available, verify actual application behavior, and recommend Join only if this task benefits from shared JSON review.

The agent handles project inspection, compatible installation, configuration and verification. Basic setup does not require a Join workspace. The bundled skill is readable instruction for an existing agent; it is not a universal installer or certification for every agent client.

The delegated path needs project-file access, command or equivalent API execution, package installation capability and authorized Flagsmith access. A missing capability or credential is reported as a blocker. Interactive in-conversation review additionally needs a host that can render the HTML and return decisions; a screenshot or downloaded file does not demonstrate that support.

## Install and operate it yourself

Requires **Node.js 20+** and an existing Flagsmith instance. The Join server and CLI have no npm runtime dependencies. Docker is only needed for the optional separate stock Flagsmith sample.

```sh
git clone https://github.com/igoreydman/join-flagsmith.git
cd join-flagsmith
node rooms/agent.mjs init
node rooms/agent.mjs serve
```

Open the URL printed by `serve`. Add `/hero` to that origin for an interactive introduction: combine two illustrative intentions with the real merge engine, then continue to manual or agent setup. Initialization creates a private, Git-ignored `.join/` workspace and can be repeated without replacing saved reviews. This is a local service: its localhost link works on that computer.

1. **Connect Flagsmith** with its instance URL and an existing authorized management credential. An SDK environment key is not a management credential.
2. Choose a project, environment and JSON configuration. The interface discovers the IDs.
3. Add your intended edits through generated fields or JSON; an agent can submit through the same review protocol.
4. Inspect the combined result and resolve competing values.
5. Review the exact target and changes, then use authorized native application or the existing agent/native handoff.

Native enabled state, targeting, variants and application-specific correctness remain outside this JSON value review. Keep your application tests.

![Manual workspace inspecting actual contributor intentions and the verified native result](docs/images/manual-desktop.png)

Actual manual workspace capture of an owned, disposable configuration after native verification. This is a different surface from the optional interactive export above.

<details>
<summary>Manual workspace at a mobile viewport</summary>

<img src="docs/images/manual-mobile.png" alt="Manual review workspace at a 390-pixel browser viewport" width="390">

Mobile layout capture; the local service still needs a reachable authorized host for phone access.

</details>

### Install the versioned archive into another project

Download [`join-flagsmith-1.3.3.tgz`](https://raw.githubusercontent.com/igoreydman/join-flagsmith/main/releases/join-flagsmith-1.3.3.tgz) from the GitHub repository archive, then run from the target project:

```sh
npm install /absolute/path/join-flagsmith-1.3.3.tgz
npx --no-install join-room init
npx --no-install join-room serve
```

Distribution is through this repository and its versioned GitHub repository archive. No npm registry publication is required. The prior [tagged 1.3.1 release](https://github.com/igoreydman/join-flagsmith/releases/tag/v1.3.1) remains available. The [archive checksum](https://raw.githubusercontent.com/igoreydman/join-flagsmith/main/releases/SHA256SUMS) identifies the packaged asset.

### Connect an agent to a JSON review

An agent can discover connections and targets, submit intentions, inspect the merged result, and continue through a scoped execution or handoff path. Discover the installed commands first:

```sh
npx --no-install join-room --help
npx --no-install join-room doctor
```

A trusted local agent needs a distinct stable `JOIN_ACTOR`; an owner-issued scoped key supplies its assigned identity. The human interface remains a complete alternative. See the [agent guide](rooms/README.md#agents) for the actual command schemas and permissions.

## Portable review and optional private storage

```sh
npx --no-install join-room artifact ROOM review.html
npx --no-install join-room portable ROOM > review.json
npx --no-install join-room resume decision.json
```

For the optional Loom visual treatment, export with `npx --no-install join-room artifact ROOM review.html --look loom`. It uses the same review data and merge engine; the default interface remains available.

The interactive export carries actual review data and merge logic. It can inspect and choose values offline. Native publication still requires an authorized agent, current source checks and the native workflow. A static receipt records the observed timestamp and scope; it is not continuous verification.

Optional [Supabase Free setup](rooms/deploy/SUPABASE.md) supports private, owner-isolated review and decision bundles. Local use needs no Supabase account. Managed storage handles bundles and authentication only. It does not host a remotely reachable Join interface, host the coordinator, or make localhost reachable from a phone. The phone artifact-host path has not been verified on a real device. It needs existing provider authorization and verified Free-plan eligibility; setup does not authorize a paid upgrade. Access and rotating refresh tokens stay in private, Git-ignored files.

### Temporary HTTPS rehearsal

For an authorized review, the optional [temporary preview helper](rooms/deploy/ANYWHERE.md) exposes only that capability-protected review through a separately authorized HTTPS tunnel. The human chooses and continues in the browser. The real CLI accepts the revision/hash-bound decision, a private waiter notifies the existing working agent, and the browser follows its actual prepared or verified state. Native application still requires existing explicit authorization and Flagsmith gates. Anyone with the link can inspect and return that review’s choices. Never tunnel the trusted-local main workspace.

An actual iOS Safari simulator trial exercised browser choice → working-agent CLI continuation → automatic local-result refresh. It used controlled local JSON and did not establish physical-phone operation or a fresh native publication. Keep the local workspace, one-review origin, tunnel and working agent available; links expire after one hour by default. This is a bounded engineering rehearsal, with no general API proxy, native publication from the browser, permanent URL or uptime guarantee. Explicit sharing opt-in can expose one specifically authorized native review; an authorized agent separately prepares, applies and verifies under native gates. It is not a complete production service for access from anywhere. An external HTTPS browser check and a mobile viewport do not establish physical iPhone access or compatibility with an in-conversation host.

## Tested boundaries

- Native integration: stock self-hosted Flagsmith **2.295.2**, one JSON-string environment-default value per review. Other versions and authentication deployments require compatibility checks.
- Native application uses the [experimental partial-update endpoint](https://docs.flagsmith.com/managing-flags/updating-flags). Approval-protected targets receive a native workflow handoff; Join does not bypass approvals or claim automatic Change Request approval.
- Source is re-read before execution. Coordination is local to one Join workspace; external writers can still race. There is no global lock or native compare-and-swap guarantee.
- Objects merge by field; arrays are atomic. Application invariants, identity targeting, variants and fleet propagation are not validated by structural merge.
- Native credentials remain server-side. Exported reviews contain configuration values and authored text, which may themselves be private; share them deliberately.
- Agent, desktop, mobile-layout and offline-artifact tests establish only the paths actually exercised. They do not establish every agent client's compatibility, phone access, adoption, product polish acceptance or customer preference.

## Run checks and rebuild

```sh
node --test rooms/test/*.test.mjs
node rooms/package.mjs /absolute/output-directory
```

Running the contract suite also requires Git for the cloud-session ignore-rule check; Git is not a runtime dependency.

The package contains source, contract tests, fonts and their licenses, deployment examples and the agent skill. The optional native integration/sample checks need their documented owned fixture prerequisites.

[MIT License](LICENSE). Join is an independent addon; Flagsmith remains the source of configuration authority.
