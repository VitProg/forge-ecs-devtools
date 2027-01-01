# Releasing packages

Release tooling has two commands. It publishes the selected current branch commit, never a reconstructed copy of an earlier release. Internal drafts and restart state are written outside Git, under the shared projects directory `__local/<repository>/releases/<commit>/`.

## Prepare and edit

Start with a clean, committed working tree and current local release tags (`git fetch origin --tags`).

```sh
npm run release:prepare -- --packages=core=0.5.4
```

A comma-separated selection is supported. Omitting a version chooses the next patch version. Public workspace dependents whose ranges would reject the new versions are included automatically. Explicitly choose minor versions for breaking pre-1.0 changes; commit subjects do not decide compatibility.

The script finds the previous release tag, or the published package's `gitHead`. If that baseline is unavailable or not an ancestor, provide a verified `--from=<commit/tag>`; it will not silently invent release history. Review the commits against the actual source changes.

Edit each selected package's English, Russian, and Spanish notes beside `release.json`. They initially contain raw commit subjects and an `EDIT BEFORE RELEASE` marker. Replace them with human-readable release notes, check the selected versions, then set `reviewed` to `true`. This review may be done by the maintainer or their assistant. Do not commit the draft or its state file.

## Preview and publish

```sh
npm run release:publish -- --plan=/absolute/path/to/release.json --dry-run
npm run release:publish -- --plan=/absolute/path/to/release.json
```

The second command is the explicit publishing action. It updates manifests, incompatible internal ranges, configured version mirrors and lockfiles; writes published changelogs in EN/RU/ES; runs the configured checks; commits the release; pushes the commit to main; creates and pushes version tags; packs and publishes packages in dependency order; then creates GitHub Releases with the edited English notes. For pnpm workspaces, packing uses pnpm to resolve `workspace:` references correctly. Existing versions are not overwritten.

Requirements: Node, Git, the repository package manager, authenticated npm and GitHub CLI, and permission to push the target branch. Local publishing uses the npm login. If npm asks for interactive approval or 2FA, complete it and rerun the same command. An OTP can be supplied through npm's normal `NPM_CONFIG_OTP` environment variable; it is not stored in draft or command arguments. No bypass tokens are generated. CI provenance requires running in a supported, configured trusted-publishing workflow; local runs do not claim provenance.

GitHub, Git and npm do not provide a single cross-service transaction. On failure, stop and inspect the error. The local `publish-state.json` records completed stages. Rerunning the same reviewed draft continues from those stages and checks existing artifact identity. Do not edit the draft or source commit during a partial release, force-move tags, delete published versions, or create temporary placeholder versions. A failed check may leave version/changelog edits in the worktree for correction before retrying. It never silently rolls back source changes.

Application dependency updates, demo/site deployment, and browser validation are separate from an npm release. This command does not deploy applications or automatically publish Chrome Web Store updates.
