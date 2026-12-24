# Releases

Whatever is on `main` is the live game. Every version that goes live is saved on the [releases page](https://github.com/placentacream/Saltlake-Speedhogs/releases) with its source and a playable `index.html`. The menu shows the version in the bottom right corner.

## Put a new version live

1. Raise the version. It is stored only in `package.json` and the lockfile, and the build puts it in the game.

   ```sh
   npm version patch --no-git-tag-version   # 0.3.291 to 0.3.292
   npm version minor --no-git-tag-version   # 0.3.291 to 0.4.0
   ```

2. Run `npm run build` and `npm test`, then commit the source with the new `index.html`.
3. Open a pull request. The check fails if the game changed but its version already has a release.
4. Merge it. The release is made automatically. Its notes are the message of the commit that reached `main`, so describe what players will notice.

If someone pushes a changed game to `main` without raising the version, it still gets a release, with the commit added to the name.

## Go back to an earlier version

Open [Go back to a release](https://github.com/placentacream/Saltlake-Speedhogs/actions/workflows/go-back.yml), press **Run workflow** and enter a release such as `v0.3.290`. The live site changes a few minutes later.

This puts the earlier game and source on `main` as a new commit. Nothing is deleted: the newer version keeps its release and its history. Use a version number that has not been used before for the next release.
