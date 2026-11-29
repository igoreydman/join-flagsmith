# Optional private Supabase bundle storage

This is an optional backend for exported review/decision JSON. It is not a Flagsmith proxy, live workspace replacement, public share link or native execution service. Self-service/local use and offline artifacts keep working without it. A stored decision is untrusted input until the authorized agent's resume path validates its room, revision, source, choices and recomputed document.

Use an authorized **Supabase Free** project. The agent can create a dedicated project through an already-authenticated official CLI after verifying the target organization is Free. Never upgrade an organization or choose paid instance sizing automatically. Free-plan availability and limits must be checked for the account; this code cannot guarantee future charges or availability.

## Agent-owned setup

`rooms/lib/supabase-setup.mjs` exports `setupSupabase({cwd,orgId,freePlanConfirmed,cli,onProgress})`. With the existing CLI signed in, it journals a dedicated project, generates database and app-owner credentials privately, applies the migration, verifies real Auth/refresh and a synthetic bundle round-trip, and checks signed-out denial. It writes private cloud configuration/session state and returns a sanitized result. It does not upload the user's existing reviews during setup.

The caller must obtain current Free-plan evidence before setting `freePlanConfirmed:true`; CLI v2's organization list does not expose a plan field. This prevents silently assuming an arbitrary organization is Free. A new account sign-in or unavailable free quota remains a concrete boundary. The helper never calls a billing upgrade, size-selection flag or terms-acceptance flag. Repeat setup reuses the journalled project and owner. An uncertain create response is checked against its unique name; it is never blindly retried into a duplicate project.

All state is in gitignored `.join` with private files mode600. The setup helper uses the owned project's admin key only in memory to bootstrap its dedicated app-owner account; it never exports or persists that key in portable/client configuration. Normal storage calls use an actual user JWT and RLS. No new browser password step is required for this authenticated CLI path. The self-service route below remains available.

## Set up

1. Inspect and apply [supabase.sql](supabase.sql) in the authorized project's SQL editor or migration workflow. It creates `public.join_bundles`, owner-scoped policies and explicit grants. It does not modify existing Flagsmith data. Require the migration to succeed before claiming remote storage works.
2. Configure the existing project's Auth provider and use an existing authorized email/password account or a current signed-in user JWT. This helper does not create users, bypass email confirmation or configure email delivery. A provider-specific confirmation or login interaction remains a real setup step.
3. Supply the project HTTPS origin and publishable/legacy anon key privately using the host's configuration system. The publishable key identifies the project; user authentication is still required. Never supply a service-role/secret key or native Flagsmith management key.
4. Use `SupabaseBundles` from `rooms/lib/supabase.mjs`. No added npm dependency is needed. `signIn({email,password})` verifies a session through Auth; alternatively supply a user `accessToken` and optional `refreshToken`. `refresh()` rotates the session through Auth and rechecks identity. Passwords and tokens are not included in bundle results. The caller owns secure persistence of rotated tokens. The Join cloud wrapper stores them privately; rejected refresh requires sign-in again.

```js
import {SupabaseBundles} from './rooms/lib/supabase.mjs';
const vault = new SupabaseBundles({
  url: process.env.SUPABASE_URL,
  publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY,
  accessToken: process.env.SUPABASE_ACCESS_TOKEN,
});
const saved = await vault.put('review', portableReviewData);
const mine = await vault.list();
const retrieved = await vault.get(saved.id);
await vault.remove(saved.id);
await vault.signOut();
```

`put('review', ...)` accepts `join.portable-review/v1`; `put('decisions', ...)` accepts `join.review-decision/v1`. Unknown schema/envelope keys are rejected. Upload the actual exporter output, never a raw room, connection or access record. The helper validates metadata structure, not the business meaning or confidentiality of arbitrary JSON configuration values. These bundles include configuration values and authored text; inspect them before uploading sensitive project data.

The API derives `owner_id` from `/auth/v1/user`, not caller input or an unverified decoded JWT. The database independently checks `auth.uid() = owner_id`. Signed-out requests have no table grants. Signed-in users may insert, read and delete their own immutable snapshots; they cannot update, reassign, truncate or read/delete another user's rows. An owner-only bundle ID is not a public link. Listing is limited to the latest 100 records; retain/delete snapshots deliberately.

## Verification and boundaries

Run:

```sh
node --test rooms/test/supabase.test.mjs
node --test rooms/test/supabase-setup.test.mjs
JOIN_TEST_DOCKER_CONTEXT=colima-flagsmith-hackathon node rooms/test/supabase-rls.mjs
```

The client and setup suites use controlled responses. The RLS harness starts and removes a fresh PostgreSQL15 container, applies/reapplies the migration, and tests owner/stranger/anon allow/deny paths using a local emulation of `auth.uid()`. Those tests alone do **not** exercise managed Auth, email delivery, API gateway, PostgREST, deployment or a phone browser.

A separate controlled managed-project trial exercised real Auth password sign-in, refresh rotation, PostgREST and owner/stranger/anonymous RLS with synthetic workers/retries data. See the sanitized [managed evidence](../../../deliverables/loop-reviews/026/supabase-managed-live.json). No existing native review or real user project payload was uploaded. This is bounded engineering evidence for that project/version, not provider-wide compatibility or user adoption.

Before declaring a managed integration ready, use two actual authorized test accounts on the intended project: A saves/reads/deletes its bundle; B cannot read, update, reassign or delete it; signed-out access fails; expiration signs out clearly; and the returned artifact opens/responds in the actual target client. Keep credentials and JWTs out of the evidence. Record which checks actually ran. A mock, local RLS pass or a stored file is not proof that a remote interactive experience works.

Primary references checked 2026-11-29: [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [password sign-in](https://supabase.com/docs/reference/javascript/auth-signinwithpassword), [sessions](https://supabase.com/docs/guides/auth/sessions).
