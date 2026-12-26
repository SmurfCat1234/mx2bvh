#!/bin/sh
# Publishes the web page to the gh-pages branch: only the files the page needs
# and the licences, taken from the current commit.
set -eu
cd "$(git rev-parse --show-toplevel)"
GIT_INDEX_FILE="$(git rev-parse --absolute-git-dir)/site-index"
export GIT_INDEX_FILE
rm -f "$GIT_INDEX_FILE"
git ls-tree -r HEAD -- index.html lib demo.dae LICENSE LICENSES NOTICE.md | git update-index --index-info
git update-index --add --cacheinfo "100644,$(git hash-object -w --stdin </dev/null),.nojekyll"
tree=$(git write-tree)
rm -f "$GIT_INDEX_FILE"
parent=$(git ls-remote origin refs/heads/gh-pages | cut -f1)
[ -z "$parent" ] || git fetch -q origin gh-pages
commit=$(git commit-tree "$tree" ${parent:+-p "$parent"} -m "Publish web page from $(git rev-parse --short HEAD)")
git push origin "$commit:refs/heads/gh-pages"
