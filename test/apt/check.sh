#!/bin/sh
# Tries linux/apt/check.sh on good and bad files. A stand-in for gh plays GitHub,
# so this needs no network and no real release.
set -eu
repo=$(cd "$(dirname "$0")/../.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/bin" "$tmp/files"
cp "$repo/linux/apt/check.sh" "$tmp/check.sh"
cat > "$tmp/bin/gh" <<'END'
#!/bin/sh
echo "$*" >> "$GH_LOG"
exit "$GH_ANSWER"
END
chmod +x "$tmp/bin/gh"
export PATH="$tmp/bin:$PATH" GH_LOG="$tmp/asked"
# v0.1.0 and v0.3.0 were tagged on a branch, v0.2.0 on main
g() { git -c user.name=test -c user.email=test@example.com -c commit.gpgsign=false "$@"; }
git init -q "$tmp/repo" && cd "$tmp/repo"
g commit -q --allow-empty -m main && git tag v0.2.0
g commit -q --allow-empty -m branch && git tag v0.1.0 && git tag v0.3.0
git reset -q --hard v0.2.0
failed=0
result() { if [ "$1" = yes ]; then echo "PASS $2"; else echo "FAIL $2"; failed=1; fi; }
# try NAME WANTED(sign|refuse) GH_ANSWER [arguments for check.sh]
try() {
  name=$1 wanted=$2; export GH_ANSWER=$3; shift 3
  : > "$GH_LOG"
  if "$tmp/check.sh" "$@" >"$tmp/out" 2>&1; then got=sign; else got=refuse; fi
  if [ "$got" = "$wanted" ]; then result yes "$name"; else result no "$name"; cat "$tmp/out"; fi
}
asked() { if grep -q -e "$1" "$GH_LOG"; then result yes "  asked GitHub with $1"; else result no "  asked GitHub with $1"; fi; }

old=$tmp/files/sharppaw_0.1.0_all.deb new=$tmp/files/sharppaw_0.2.0_all.deb
echo good > "$old"; echo good > "$new"
(cd "$tmp/files" && sha256sum sharppaw_0.1.0_all.deb) > "$tmp/known.sha256"

try "old release, the file we know: sign" sign 1 v0.1.0 "$old"
echo swapped > "$old"
try "old release, swapped file: refuse" refuse 0 v0.1.0 "$old"
try "new release, GitHub has proof: sign" sign 0 v0.2.0 "$new"
asked "attestation verify"
asked "--repo sharathspawar/SharpPaw"
asked "--signer-workflow sharathspawar/SharpPaw/.github/workflows/release.yml"
asked "--source-ref refs/tags/v0.2.0"
try "new release, no proof: refuse" refuse 1 v0.2.0 "$new"
try "new release, tag not on main: refuse" refuse 0 v0.3.0 "$new"
try "new release, tag does not exist: refuse" refuse 0 v0.4.0 "$new"
try "file does not exist: refuse" refuse 1 v0.2.0 "$tmp/files/none.deb"
try "no file given: refuse" refuse 0 v0.2.0
exit $failed
