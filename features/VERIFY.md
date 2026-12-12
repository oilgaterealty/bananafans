# Feature verification

CI runs `npm run check:rules`, `npm test`, and `npm run build` for pull requests and pushes to main.

Each covered feature in [feature-map.json](feature-map.json) links one exact, runnable `node:test` title in the file listed by `npm test`. The app suites use temporary storage, fakes for Worker bindings, and isolated loopback for HTTP checks.

The map caps existing coverage gaps by feature ID. When a gap closes, replace its description with the named test and lower `gapsAllowed`. CI compares the map and per-file rule baseline with the Git base commit. When rule debt falls, reduce the matching baseline count or remove its zero entry.

The five source checks flag fixture references and literal records, untokenized colors, explicit TypeScript `any` and suppression comments, visible shell-scrollbar styles, and free-text controls. The stylesheet's `@theme` and `:root` custom properties own color tokens. Free-text controls are counted as debt when they use raw text-entry elements. Use a shared dictation-enabled control when one is available.

Run `npm run check:rules` locally to check current source and run the gate's regression tests. CI additionally locks baseline entries and gap IDs against the event's base commit.
