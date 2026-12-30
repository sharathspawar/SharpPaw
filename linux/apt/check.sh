#!/bin/sh
# May this .deb be signed? linux/apt/check.sh TAG FILE
# Ends with 0 for yes. Anything else stops the apt page from being published.
# Run it in a checkout of main that has all tags.
# test/apt/check.sh tries every case.
set -eu
tag=$1 file=$2
here=$(cd "$(dirname "$0")" && pwd)
repo=sharathspawar/SharpPaw
[ -f "$file" ] || { echo "$file does not exist" >&2; exit 1; }

# Releases older than the proof of origin: only the exact file we know.
known=$(awk -v name="$(basename "$file")" '$2 == name { print $1 }' "$here/known.sha256")
if [ -n "$known" ]; then
  echo "$known  $file" | sha256sum -c -
  exit
fi

# All others: the tag must be on main, not on some branch,
git merge-base --is-ancestor "refs/tags/$tag" HEAD || { echo "$tag is not on main" >&2; exit 1; }
# and GitHub must have proof that release.yml built this very file from this tag.
gh attestation verify "$file" --repo "$repo" --source-ref "refs/tags/$tag" \
  --signer-workflow "$repo/.github/workflows/release.yml" --deny-self-hosted-runners
