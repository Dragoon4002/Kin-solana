# Feature docs (mobile ports, Dec 12)

One doc per feature: purpose, flow, exact methods/files, doc findings (with source URLs + versions), plan.
Written before building so later work can refer back.

| Feature | Doc | Routes (mobile/src/app) | Owns |
|---|---|---|---|
| Circle join link | circle-join.md | `circle/join.tsx` | that file + `components/circle/` |
| Autopay | autopay.md | `autopay/index.tsx`, `autopay/[id].tsx` | those + `components/autopay/` |
| Family pot | family-pot.md | `pot/index.tsx`, `pot/[id].tsx`, `pot/join.tsx` | those + `components/pot/` |
| Gifts | gifts.md | `gift/index.tsx`, `gift/open.tsx` | those + `components/gift/` |
| Chores | chores.md | `chores/index.tsx`, `chores/[id].tsx` | those + `components/chores/` |
| Money overview | money-overview.md | `money.tsx` (stack page, not a tab) | that file + `components/money/` |

Shared (main agent only): `lib/**`, `components/ui.tsx`, `components/programs/kit.tsx`, `(tabs)/explore.tsx`, `_layout.tsx`, `app.json`, `package.json`.
Explore tiles for all six already exist. Tests: `mobile/test/*.test.ts`, run `pnpm test` in `mobile/`.
