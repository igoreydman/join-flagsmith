---
name: flagsmith-project
description: Set up or extend Flagsmith in an existing project, verify real application behavior, and recommend optional configuration review only when the task benefits. Use for requests such as “set up Flagsmith for this project.”
---

# Flagsmith for the user's project

Complete the user's project task with their existing agent. The user does not need to learn Join, room IDs, contributor identities or a second dashboard. Preserve self-service use when that is their preference. This skill is an agent instruction, not an installer or a claim that every agent client supports it.

## Keep the three systems separate

The user's application is the project being changed. Flagsmith stores and evaluates its configuration, serves flags through its SDK, and owns permissions and publication approvals. Join is an optional review tool for independently authored JSON configuration intentions; the existing agent integrates the reviewed result into that same project's authorized Flagsmith environment. Join does not replace Flagsmith, its SDK, or the user's agent.

Installing Join is separate from installing a Flagsmith SDK in the application. `join-room init` creates a private local review workspace; it does not install an application SDK, provision Flagsmith, or connect an account. A prepared Join result is not publication; verify native/SDK and actual application behavior separately.

Join's own development environment is another consumer project. Its internal flags, credentials, measurements, scripted examples and development launcher are not prerequisites for customers. Never copy the maintainers' instance, environment, feature names or development configuration into a user's project. Inspect that project's own authorized connection and actual task. A sample, tutorial, development workspace or recorded replay is not a connected customer environment. Keep that distinction explicit in setup outputs and handoffs, without making the user learn our internal workflow.

## Start from the actual project

Inspect repository instructions, framework, runtime, package manager, lockfile and existing flag integration. Reuse working SDK initialization and authorized configuration. Identify a small useful application behavior to flag from the current task; do not invent an experiment or a multi-agent scenario merely to demonstrate a tool.

Check the agent's real capabilities: project reads/edits, shell/package installation, available Flagsmith connection or CLI, browser/app execution, and conversation artifact support. Use supported available tools first. Missing shell, account access, credentials or artifact rendering is a concrete boundary, not successful setup. Request only missing input that blocks the next necessary action. Never print a management secret in the conversation, source, artifact or evidence.

## Use the native baseline

Read the current [official integration overview](https://docs.flagsmith.com/integrating-with-flagsmith/integration-overview), then the SDK documentation for this project's architecture. Choose client or server evaluation deliberately; server and management credentials stay out of client bundles. Install through the project's package manager and preserve its conventions.

Reuse an authorized existing instance when supplied. For a requested local playground, follow the official [coding-agent local setup](https://docs.flagsmith.com/getting-started/run-locally-with-a-coding-agent); inspect prerequisites and ports without stopping unrelated services. Do not silently provision a hosted account or treat a local playground as production deployment.

Basic flag setup does not require experimentation. Only follow the official [experiment agent setup](https://docs.flagsmith.com/experimentation/set-up-with-a-coding-agent) when that is the requested outcome; verify current SDK/event and warehouse prerequisites. Follow authorization and explicit confirmation in the selected native workflow, accounting for authorization already supplied.

Integrate the flag at the real application decision point with a deliberate fallback. Exercise that path with the intended configuration and its alternative where feasible. Preserve application errors and source locations. A package install, mocked SDK or management API response alone does not prove the app uses the flag. Report exactly which native, SDK and application observations passed.

## Recommend Join only when the task earns it

Native Flagsmith plus the existing agent is the baseline. Skip Join for straightforward setup, a single clear edit or ordinary flag management. Explain that choice briefly if recommendations were requested.

Join can help when a real JSON configuration task has separately authored intended changes, a disagreement needing human choice, or a reviewable merged result whose independent edits must be preserved. One agent plus a human is sufficient; do not create artificial contributors. State the concrete work it removes and its additional setup/runtime cost. Join does not establish application correctness, hold a global lock on other writers or replace native permissions and approvals.

For a justified review, read [the Join handoff reference](references/join-handoff.md). Discover the installed CLI's actual command map before running it. Commands marked capability-dependent are unavailable until the installed version advertises them. Preserve the self-service UI as an equivalent option; do not require it for the delegated path.

## Deliver usable output

Return what changed in the project, the useful behavior that now works, what was exercised, and the next action or exact blocker. Keep setup details subordinate to that result. Do not make the human transcribe IDs the agent can discover.

Before returning a live app or review URL, verify its process survives any setup or sub-agent session ending. Use the owning agent’s persistent execution session or the project’s existing preview service, retain ownership, then reopen the URL. If persistence is unavailable, report live delivery blocked.

When an interactive artifact is useful, check that the actual conversation/client supports interactive HTML and decision return. Use actual review data and bundled merge logic when the installed exporter supports them. Open the output in the actual target surface and exercise a real choice; a screenshot or downloaded file alone is not proof of an inline interactive experience. Mark untested client/device support as unverified. A localhost address reaches only the machine hosting it and is not a phone delivery route.

An offline artifact may review and export decisions, but native execution remains with an authorized agent against current source. It must not imply live connection or verification. Choices return as an explicit handoff, then are checked against current room revision/result before execution. Show native/SDK read-back only after it occurs, with timestamp and scope. A saved receipt is historical evidence, not continuous verification.

If the client cannot render or return a working artifact, provide an honestly labelled supported output or reachable authorized surface and state the missing capability. Do not claim promised interactive delivery passed. Do not publish or expose a service merely to make a local link accessible. If managed infrastructure is authorized, preserve the user's Supabase free-plan constraint; do not enable paid provisioning to bridge a missing capability. Treat managed Auth, storage and remote delivery as unverified until their actual paths pass.

## Verify the task, not the sales story

Record sanitized commands, versions, changed files, elapsed time, human actions, actual application/native evidence and remaining gaps. Repeat setup reuses the existing integration and preserves unrelated work. A fixture, synthetic model session or browser check establishes bounded mechanics; it does not establish demand, adoption or user preference.
