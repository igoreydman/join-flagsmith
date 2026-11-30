# Current problem evidence and controlled test scope

## One recent related report

The current external signal is **one recent related report**, [Flagsmith #7931: Change Requests can silently overwrite concurrent changes on commit](https://github.com/Flagsmith/flagsmith/issues/7931), opened by **adamvialpando on 2026-07-01**.

It describes a stale Change Request carrying captured segment-override value/enabled state into a later manual commit. The issue was **closed / not_planned on 2026-11-26**, but the [closure comment](https://github.com/Flagsmith/flagsmith/issues/7931#issuecomment-7197997701) says the work is tracked internally as **ENG-1006** and GitHub tracking was consolidated. Closure is not proof that the reported behavior was fixed.

This report supports investigating how carried-forward state can overwrite useful changes. It does **not** demonstrate the same path as our direct whole-JSON test below, prove demand for Join, or establish that Join repairs native Change Requests. This is a statement of current evidence support, not a claim that this report originally determined the project's selection.

Source status was rechecked through the GitHub connector on **2026-11-30 UTC**. No affected-user count, customer count, frequency or demand estimate is verified.

## What our engineering test establishes

On 2026-11-29, an owned disposable **Flagsmith 2.295.2** environment allowed direct JSON-string environment-default updates without requiring native Change Requests. A scripted harness created two intended complete copies from the same baseline, wrote them sequentially, and read each result from both the management API and environment SDK.

| Observation | Structured logging | Worker limit | Retries | Timeout |
| --- | --- | --- | --- | --- |
| Shared baseline | Off | 4 | 2 | 1500 ms |
| A's intended complete copy | On | 6 | 2 | 1500 ms |
| B's intended complete copy | Off, carried unchanged from baseline | 8 | 3 | 2000 ms |
| Native API and SDK after A's write | On | 6 | 2 | 1500 ms |
| Native API and SDK after B's whole-value write | **Off: A's logging edit lost** | 8 | 3 | 2000 ms |
| Join collecting those intentions before another native write | **On: A's edit retained** | **Explicit choice: 6, 8 or original 4** | **3 retained** | **2000 ms retained** |

Join also preserved unrelated region/metrics fields. Its result was **not prepared or applied** at this observation; the worker disagreement remained unresolved and the disposable flag was restored to baseline.

This establishes whole-value replacement in that unprotected path and Join's field-intention preservation during collection. It is an engineering reproduction, not another affected customer or an independent user incident. The inputs were scripted, not two independently operating agents. Native Change Requests were neither exercised nor bypassed.

The useful job Join implements is collecting separately authored intended edits before a final write, preserving compatible fields and making disagreements explicit. Application correctness, native permissions and approvals remain separate. The related report and this test do not establish how often teams need that additional review.

## Dated historical background

These older records provide context, **not current demand or a current reporter count**:

- [#3463: Add concurrency check when updating flags config value](https://github.com/Flagsmith/flagsmith/issues/3463), opened by rfriend-zilo on **2024-02-26**, directly reported the older same-value drawer overwrite. It was **closed / completed on 2025-11-19**. A [maintainer response](https://github.com/Flagsmith/flagsmith/issues/3463#issuecomment-2470958576) points to native Change Requests detecting the condition and warning users, and questions the need for a separate solution.
- [#4145: Prevent versioned change requests from overwriting each other](https://github.com/Flagsmith/flagsmith/issues/4145), opened by maintainer matthewelwell on **2024-06-11**, concerned snapshot-based segment-override loss. It was **closed / completed on 2024-07-25**. The [native diff-based response](https://github.com/Flagsmith/flagsmith/issues/4145#issuecomment-2191007121) describes applying intended changes and refusing conflicts. We did not independently retest that historical fix.

These records do not establish an unfixed current native defect. Existing native controls should be used when they solve the task. No customer validation or production adoption is claimed here.

[Interactive explanation](https://join-for-flagsmith.tarpit-ai.chatgpt.site) · [Demo](https://join-for-flagsmith.tarpit-ai.chatgpt.site/demo/) · [Install and use Join](../README.md)
