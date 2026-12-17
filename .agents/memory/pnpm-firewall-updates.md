---
name: Replit pnpm firewall updates
description: Resolve package-firewall 403 errors from older locked npm tarballs in pnpm workspaces.
---

When `pnpm install` fails with `ERR_PNPM_FETCH_403` from Replit's package firewall, inspect the rejected package and update it to a current compatible release. For a blocked transitive dependency, update its direct parent so the lockfile resolves a newer child. Keep major-version changes out unless the project's peer dependencies support them, then verify with a frozen install.

**Why:** An imported workspace can have a valid lockfile whose older package tarballs are rejected by the firewall; updating compatible direct dependencies or parents can restore installation without replacing the stack.

**How to apply:** Check each rejected package's latest version and peer compatibility, update the smallest relevant dependency set, then run `pnpm install --frozen-lockfile` and the affected builds.
