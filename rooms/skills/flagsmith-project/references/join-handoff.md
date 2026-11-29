# Conditional Join handoff

Read only when the actual task benefits from shared JSON intention review. Core setup stays in native Flagsmith and the user's project.

## Ownership at each handoff

Keep the target application, its Flagsmith environment, and its optional Join workspace distinct. Use that application's own authorized resources. Join's maintainers also use Flagsmith during development; those internal flags, credentials, records and launch commands are not part of customer setup. Do not copy a development example or room into a user's project and call it integration.

State the current step plainly: application SDK installed; Join workspace initialized; user's Flagsmith connection established; review saved; result received by the agent; native approval pending; native value applied; or actual application behavior verified. Each is separate evidence. `init` only creates local Join state. The download does not require access to the maintainers' development environment. A normal install sends no internal development measurements.

## Capability and delivery checks

Use installed `join-room --help` (or `node <package>/rooms/agent.mjs --help`) and `doctor`. A command in this reference is not proof the installed version supplies it. Doctor checks workspace reachability and role/identity; it does not prove project SDK integration, native application or artifact delivery.

The agent client needs CLI or documented HTTP API execution. The conversation also needs an interactive HTML renderer and decision return channel to claim inline interaction. Shared protocol does not establish another client's compatibility. Keep keys in subprocess environment or the private credential store; a scoped `JOIN_KEY` can bind actor identity. Never embed it in an artifact.

### Project init: capability-dependent

If installed help advertises `init`, inspect its actual usage and generated plan before running it in the project. Reuse existing configuration. Do not assume SDK installation, Flagsmith provisioning or every-framework adaptation unless the command demonstrates them. If absent, perform native SDK setup directly; do not fabricate a command or block native setup on Join.

### Interactive export and resume: capability-dependent

If advertised, `join-room artifact ROOM OUTPUT.html` exports the review for interaction. Read that version's usage and output contract. It must contain actual baseline/intentions and the working merge behavior, without management or workspace access secrets. Test a real conflict choice and an independent edit in the target renderer. A historical HTML receipt is a different output.

If available, `join-room resume DECISION.json` consumes the returned artifact decision handoff. Verify its room/revision/hash binding and exact resulting changes. Resume is not authorization to publish. Native publication still requires the standard authorized apply path and native gates. Use the installed command schema rather than inventing decision fields.

A host followup can return choices only if that client supplies it; otherwise label the download-and-return fallback and its manual step. If export is absent, inline delivery is unavailable in that build. A screenshot or another device's localhost is not passing artifact evidence.

### Optional managed bundles

Use the [Supabase setup guide](../../../deploy/SUPABASE.md) only when remote private bundle persistence is requested and an authorized Free project is available. Authenticated owner-only storage is not public artifact hosting, native execution or a working phone experience. Keep management and user session credentials out of portable data; configuration values themselves may be sensitive. Verify the managed Auth/REST/RLS path before calling it ready.

## Existing review protocol

1. Set `JOIN_URL` to the agent-reachable authorized workspace. Run doctor, then use `connections`, `projects CONNECTION`, `environments CONNECTION PROJECT`, and `flags CONNECTION PROJECT ENVIRONMENT` as needed. Native credentials remain server-side. Do not create access keys or connect production instances beyond authorization.
2. Create a room for the discovered JSON configuration or join the supplied room. Avoid a room when native editing suffices. Agent delivery means prepared-result handoff, not native application.
3. Snapshot supplies the common `base`. Build each whole-document intention from that base, preserving unrelated fields and JSON types. Submit with `propose ROOM intended.json`; use stable `JOIN_ACTOR` when a scoped key does not assign identity. `JOIN_NAME` and `JOIN_REASON` retain readable intent. Revisions replace that actor's proposal; do not impersonate contributors.
4. Inspect exposes independent changes and unresolved choices. Present real disagreement to the human unless existing task policy authorizes the decision. Missing contributors are not agreement.
5. Return choices bound to room identity and exported revision/result. Check current state and reject stale/mismatched handoffs before replay. An offline choice does not publish a native value.
6. For authorized completion, resolve against current revision, inspect the merged value/hash, and prepare. Agent delivery uses `await ROOM` for the exact prepared result. Native execution needs current revision/hash, publisher access and the supported connector; native approval requirements remain. Never bypass them with legacy writes.
7. Distinguish prepared, approval pending, applied but unverified, and verified read-back. Record source version and verification time. A later external change prevents claiming the saved result is still current.

## Current boundary

The installed capability probe is authoritative. This reference does not promise init, export, phone access or provider integration before that exact path is exercised. The self-service workspace remains usable independently.
