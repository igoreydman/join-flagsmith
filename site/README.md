# Join presentation site

The presentation site introduces Join with an interactive, sample-data explanation of overlapping edits to a single Flagsmith JSON setting.

Site URL: https://join-for-flagsmith.tarpit-ai.chatgpt.site

The real tool and its installation instructions are at https://github.com/igoreydman/join-flagsmith. This static page does not connect to Flagsmith, install a project, charge a payment or provide a production review backend.

## Run locally

Python 3 is the only build dependency. No package installation, credentials, backend or account is required.

```sh
python3 build.py
python3 -m http.server 8000 --directory dist
```

Open `http://localhost:8000` on the same computer. For another device or a submission, use the hosted HTTPS site URL instead of localhost.

## Edit

- `src/hero.html`: interactive explanation, sample settings and merge logic.
- `index.template.html`: standalone document, browser-local state, site typography and metadata.
- `site-project-link.partial.html`: GitHub entry link.
- `site-proof.partial.html`: controlled evidence and boundaries.
- `dist/`: static deployable output, including an embedded font and favicon.

Run `python3 build.py` after edits. All example changes stay in the browser. Only the selected sample state is remembered in local storage; there are no analytics or data APIs.

The visual system is blackcurrant `#20142c`, lavender `#efe8fb`, and lilac `#ab78f7` / `#d4b6ff`. Motion connects proposed edits to the resulting app features, stops after the action, and honors reduced-motion preferences. Buttons use action labels without diagonal arrows.

## Publish with Sites

`.openai/hosting.json` records this owner’s Sites identity and the static `dist` directory. An authorized owner can update the same Site using the Sites skill’s source synchronization and deployment workflow. To publish an independent copy under another account, register a new Site and use its returned project ID rather than this owner’s ID. No credentials are stored in this source tree.

## Behavior to verify after editing

Compare **Before Join** and **With Join**: the standard form becomes a saved-details, one-step checkout while support chat remains available. Choose each order-limit option; the two independent features must remain. Replay must visibly show the before state again. Also verify keyboard operation, narrow layouts, reduced motion and both setup paths.

Controlled reproduction establishes the stale whole-value-write mechanism. Population, recurrence, comparative time savings and user preference remain unmeasured. Existing agents or native approvals may already meet a project’s needs.

Embedded Inter font licensing: [SIL Open Font License](../src/web/fonts/inter-OFL.txt).
