# Why Join reviews independently authored JSON changes

When two tasks edit copies of one shared configuration, useful work can disappear inside the next whole-value update. Join collects those intended edits before the final write, keeps compatible fields together and makes competing values an explicit decision. That concrete, inspectable job is why we chose this problem.

The starting evidence is **three relevant public Flagsmith issue records by three distinct authors, including a maintainer**. **Only one is a direct report of the same configuration-value overwrite.** The other two concern related Change Request and segment-override behavior. This is a source count, not three customers, three independent incidents of the same bug, or a measure of affected users.

Sources rechecked through the GitHub connector on **2026-11-30 UTC**; initial research was collected on 2026-11-28.

## Public reports and native responses

| Primary record | Author and date | What it establishes | Current status and counterevidence |
| --- | --- | --- | --- |
| [#3463: Add concurrency check when updating flags config value](https://github.com/Flagsmith/flagsmith/issues/3463) | `rfriend-zilo`, 2024-02-26 | Direct same-value report: two people open a configuration drawer; the second saves from its older view and loses the first person's change. | **Closed / completed**, 2025-11-19. In [comment 2470958576](https://github.com/Flagsmith/flagsmith/issues/3463#issuecomment-2470958576), maintainer `kyle-ssg` points to native Change Requests detecting this and warning the user, and questions whether a separate solution is justified. |
| [#4145: Prevent versioned change requests from overwriting each other](https://github.com/Flagsmith/flagsmith/issues/4145) | Maintainer `matthewelwell`, 2024-06-11 | Historical related case: two versioned Change Requests add different segment overrides, but publishing the second snapshot loses the first override. | **Closed / completed**, 2024-07-25. The maintainer [describes the native diff-based solution and conflict refusal](https://github.com/Flagsmith/flagsmith/issues/4145#issuecomment-2191007121). We did not independently retest that native fix; this historical issue is not evidence that it remains unfixed. |
| [#7931: Change Requests can silently overwrite concurrent changes on commit](https://github.com/Flagsmith/flagsmith/issues/7931) | `adamvialpando`, 2026-07-01 | Related stale Change Request/segment-ordering report: a captured override can carry old value/enabled fields into a later manual commit. | **Closed / not_planned**, 2026-11-26. [Comment 7197997701](https://github.com/Flagsmith/flagsmith/issues/7931#issuecomment-7197997701) says the work is tracked internally as `ENG-1006` and the GitHub issue was closed to consolidate tracking. Closure is not proof of a fix. |

We excluded [#6858](https://github.com/Flagsmith/flagsmith/issues/6858), a segment-priority assignment race, from this count because it concerns a different mechanism.

## What we reproduced ourselves

On 2026-11-29, an owned disposable **Flagsmith 2.295.2** environment allowed direct JSON-string environment-default updates without requiring native Change Requests. A scripted two-intention harness started both edited copies from the same baseline, applied each complete value in sequence, and read each result from both the management API and environment SDK.

| Observation | Structured logging | Worker limit | Retries | Timeout |
| --- | --- | --- | --- | --- |
| Shared baseline | Off | 4 | 2 | 1500 ms |
| A's intended complete copy | On | 6 | 2 | 1500 ms |
| B's intended complete copy | Off, carried unchanged from baseline | 8 | 3 | 2000 ms |
| Native API and SDK after A's write | On | 6 | 2 | 1500 ms |
| Native API and SDK after B's whole-value write | **Off: A's logging edit lost** | 8 | 3 | 2000 ms |
| Join collecting the same two intentions before another native write | **On: A's edit retained** | **Explicit choice required: 6, 8 or original 4** | **3 retained** | **2000 ms retained** |

The API and SDK agreed on the loss. Join preserved unrelated region/metrics fields as well as the independent edits shown above. Its result was **not prepared or applied** at this stage. The disposable flag was restored to its baseline. These are two scripted engineering inputs, not two independently operating agents or customer sessions.

This demonstrates whole-value replacement in that unprotected path and Join's collection behavior. It does **not** reproduce or repair a native Change Request bug or establish that all Flagsmith workflows lose changes. Native Change Requests were not exercised or bypassed; existing native controls remain authoritative.

## What remains unknown

The reports and controlled reproduction do not establish how many people encounter this, how often it happens, what it costs them, customer demand for Join, or production adoption. They do not establish behavior across every Flagsmith version, plan or workflow.

No customer validation, production adoption or frequency estimate is claimed.

[Try the current interactive explanation](https://join-for-flagsmith.tarpit-ai.chatgpt.site) · [Watch the demo](https://join-for-flagsmith.tarpit-ai.chatgpt.site/demo/) · [Install and use Join](../README.md)
