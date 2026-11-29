# Temporary HTTPS rehearsal

The optional `rooms/scripts/anywhere-preview.mjs ROOM_ID` origin exposes one owned **local JSON** review, with no native target, workspace index, credential or general API proxy. It binds to loopback. Put a temporary HTTPS tunnel in front of that port only; never tunnel the trusted-local main workspace. The script is an engineering rehearsal helper, not permanent production hosting.

Set `JOIN_URL` to the agent's local workspace and optionally `JOIN_ANYWHERE_PORT` (default4389). The origin writes its unguessable capability path to a private `JOIN_ANYWHERE_STATE` file. Anyone possessing the link can inspect and return that synthetic review's choices. Keep the origin and tunnel processes running for availability. No uptime or persistent URL is promised.

The actual bundled review/merge UI renders fresh room data on every GET. Its return action submits the revision/hash-bound decision through the real agent CLI `resume` command. It cannot prepare or apply native configuration. Stale or closed decisions remain rejected. A returned decision is not native verification.

Controlled external HTTPS GET and390px browser choice→POST→CLIresume were exercised in loop026. This is externally reachable web-browser evidence, **not** a physical iPhone or in-conversation client compatibility test. Use the actual client/device before claiming those surfaces work. No real user project payload was published during this rehearsal.

## Explicit native-room sharing

`JOIN_ANYWHERE_ALLOW_NATIVE=1` or `--allow-native` permits one explicitly selected native review. This opt-in is not publishing authority: the browser only returns decisions through CLI resume; an authorized agent separately prepares/applies/verifies under native gates. Sharing includes that review's configuration values and authored intentions. Obtain specific authorization for that payload and destination before making its capability link public. Native credentials remain excluded by the portable receipt allowlist.

The origin accepts `JOIN_KEY` privately for authenticated local-workspace reads and passes the existing environment to the real CLI; no key is embedded in HTML. Temporary files use the platform's `os.tmpdir()`. An agent may own installation/startup/tunnel processes; self-service users can run the same helper. Expose only this selected origin, never the local workspace service. General project/device compatibility is not inferred from the controlled trial.

Loop026 native-room generalization was exercised through local return→real CLI resume→preparation on owned flag5. Its public tunnel was refused by automatic approval review because the specific payload/destination lacked explicit authorization. Therefore the public link remains a synthetic rehearsal; there is no verified public-native pipeline claim.
