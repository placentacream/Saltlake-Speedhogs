#!/usr/bin/env bash
# Commit the files of an earlier release on top of the current branch. History
# is kept, so the newer work can be brought back. .github stays as it is.
set -euo pipefail

tag=$1
git rev-parse -q --verify "refs/tags/$tag^{commit}" >/dev/null || {
  echo "::error::There is no release called $tag"
  exit 1
}
git rm -rq --ignore-unmatch -- . ':!.github'
git checkout "refs/tags/$tag" -- . ':!.github'
if git diff --cached --quiet; then
  echo "$tag is already live"
  exit 0
fi
git -c user.name='github-actions[bot]' \
  -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
  commit -qm "Go back to $tag"
