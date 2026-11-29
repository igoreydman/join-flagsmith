# Temporary HTTPS rehearsal

The optional `rooms/scripts/anywhere-preview.mjs ROOM_ID` origin exposes one selected review, with no workspace index, credential or general API proxy. Native reviews require explicit sharing opt-in and authorization for the configuration values; local JSON rehearsals are the default. It binds to loopback. Put a temporary HTTPS tunnel in front of that port only; never tunnel the trusted-local main workspace. The script is an engineering rehearsal helper, not permanent production hosting.

Set `JOIN_URL` to the agent's local workspace and optionally `JOIN_ANYWHERE_PORT` (default4389). The origin writes its unguessable capability path to a private `JOIN_ANYWHERE_STATE` file. Anyone possessing the link can inspect and return that synthetic review's choices. Keep the origin and tunnel processes running for availability. No uptime or persistent URL is promised.

The actual bundled review/merge UI renders fresh room data on every GET. Its return action submits the revision/hash-bound decision through the real agent CLI `resume` command. It cannot prepare or apply native configuration. Stale or closed decisions remain rejected. A returned decision is not native verification.

Controlled external HTTPS GET and390px browser choice→POST→CLIresume were exercised in loop026. This is externally reachable web-browser evidence, **not** a physical iPhone or in-conversation client compatibility test. Use the actual client/device before claiming those surfaces work. No real user project payload was published during this rehearsal.

## Explicit native-room sharing

`JOIN_ANYWHERE_ALLOW_NATIVE=1` or `--allow-native` permits one explicitly selected native review. This opt-in is not publishing authority: the browser only returns decisions through CLI resume; an authorized agent separately prepares/applies/verifies under native gates. Sharing includes that review's configuration values and authored intentions. Obtain specific authorization for that payload and destination before making its capability link public. Native credentials remain excluded by the portable receipt allowlist.

The origin accepts `JOIN_KEY` privately for authenticated local-workspace reads and passes the existing environment to the real CLI; no key is embedded in HTML. Temporary files use the platform's `os.tmpdir()`. An agent may own installation/startup/tunnel processes; self-service users can run the same helper. Expose only this selected origin, never the local workspace service. General project/device compatibility is not inferred from the controlled trial.

Loop026 initially stopped native sharing when automatic approval review rejected its unspecified payload/destination. After the user explicitly approved sharing only owned disposable flag5's worker/logging JSON and test intentions through Cloudflare, external HTTPS390px interaction → real CLI resume → preparation passed. Native apply was separately refused because sharing approval did not authorize that mutation; it was not performed in this test. The final native review is a read-only prepared record, not native verification. See the exact bounded evidence in deliverables/loop-reviews/026/anywhere-native5-https.json.


## Agent-led and self-service operation

When asked to share a specific review, the agent discovers its room ID, checks sharing authorization and sensitivity, starts this single-room origin on an unused loopback port, starts an HTTPS tunnel to that port, and returns the capability URL. The human need not install a tunnel, manage IDs or operate the local dashboard. Users who prefer self-service can perform the same steps. The origin and tunnel must remain running; the agent owns that lifecycle and should report temporary availability honestly.

For an explicitly authorized native room:

```sh
JOIN_URL=http://localhost:4331 JOIN_ANYWHERE_ALLOW_NATIVE=1 \
  node rooms/scripts/anywhere-preview.mjs SELECTED_ROOM
cloudflared tunnel --url http://127.0.0.1:4389 --no-autoupdate
```

The official Cloudflare client can be installed by the agent from its official distribution. No Cloudflare account is required for this temporary quick tunnel. Read the capability path from the private state file and combine it with the printed HTTPS origin; never publish a workspace key. Test that actual external URL and a decision return before handing it over. Publish/verify remains a separate agent operation requiring existing authorization. A permanent service, custom domain, physical phone test and arbitrary client compatibility have not been established by this rehearsal.

## Waiting agent and live continuation (loop029)

The agent starts the private waiter **before** handing over the URL:

```sh
node rooms/scripts/watch-remote-review.mjs /private/path/review-state.json
```

The file is the same `JOIN_ANYWHERE_STATE` passed to the origin. The waiter exits with the room, accepted revision and result hash after the real CLI has resumed a new decision. It performs no preparation or native operation. The existing working agent then inspects the room, prepares and retrieves the result; native apply still needs that task's explicit publishing authority. The human only chooses and continues in the browser. `--latest` deliberately retrieves the last accepted event after an interrupted agent turn; inspect current state before continuing. A timeout leaves the review unchanged and can be resumed.

Only after successful submission does the browser poll the capability-scoped status endpoint. It refreshes the allowlisted artifact when the actual room advances. Before submission it does not refresh away local choices. The UI distinguishes received, locally prepared, native prepared, applying, verified, and interrupted/changed states. A local JSON result never becomes native verification. Repeated identical accepted bundles return the recorded acknowledgment; stale or altered decisions must still pass the core revision/source/hash checks. The bridge serializes submissions, has a one-megabyte body limit, and defaults to a one-hour lifetime (`JOIN_ANYWHERE_TTL_MS` can change this). Expiry returns HTTP410; ask the agent for a new link. No native key, general workspace route, or apply endpoint is exposed.

This is agent-owned temporary availability, not managed hosting: both local workspace and review origin, the HTTPS tunnel, and the agent continuation must remain available. Quick tunnels have no uptime guarantee and their URL changes when restarted. An offline phone may reconnect to the same unexpired link while those processes remain running. Physical-device use is not established by a390px browser test or an iOS simulator; report the exact surface exercised.
