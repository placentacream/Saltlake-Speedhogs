#!/usr/bin/env bash
# Save a release for each commit given, oldest first, unless that exact game
# already has one. The tag is the version in package.json. If someone changed
# the game without raising the version, the commit is added to the tag.
set -euo pipefail

for commit in "$@"; do
  # A new branch or a force push can name a commit that isn't here.
  git cat-file -e "$commit:index.html" 2>/dev/null || continue
  version=$(git show "$commit:package.json" | node -p 'JSON.parse(require("fs").readFileSync(0)).version')
  tag="v$version"
  if git rev-parse -q --verify "refs/tags/$tag" >/dev/null; then
    git diff --quiet "$tag" "$commit" -- index.html && continue
    tag="$tag-$(git rev-parse --short=7 "$commit")"
    git rev-parse -q --verify "refs/tags/$tag" >/dev/null && continue
  fi
  git show "$commit:index.html" > "$RUNNER_TEMP/index.html"
  git tag "$tag" "$commit"
  git push -q origin "refs/tags/$tag"
  gh release create "$tag" "$RUNNER_TEMP/index.html#Playable game (index.html)" --verify-tag \
    --title "Saltlake Speedhogs $tag" \
    --notes "$(git log -1 --format=%B "$commit" | grep -v '^\(Co-Authored-By\|Claude-Session\):' || true)" \
    --latest
done
