#!/bin/sh
# Builds the apt download page: linux/apt/build.sh FOLDER_WITH_DEBS SITE_FOLDER
# Needs apt-ftparchive (apt-utils) and the signing key in gpg.
set -eu
debs=$1 site=$2
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$site/apt"
cp "$debs"/*.deb "$site/apt/"
cp "$here/sharppaw.gpg" "$site/sharppaw.gpg"
cat > "$site/index.html" <<'END'
<!DOCTYPE html>
<meta charset="utf-8">
<title>SharpPaw</title>
<meta http-equiv="refresh" content="0; url=https://github.com/sharathspawar/SharpPaw">
<a href="https://github.com/sharathspawar/SharpPaw">SharpPaw on GitHub</a>
END
cd "$site/apt"
apt-ftparchive packages . > Packages
gzip -k9 Packages
apt-ftparchive -o APT::FTPArchive::Release::Origin=SharpPaw -o APT::FTPArchive::Release::Label=SharpPaw \
  -o APT::FTPArchive::Release::Suite=stable release . > ../Release
mv ../Release Release
gpg --batch --yes --clearsign -o InRelease Release
gpg --batch --yes --armor --detach-sign -o Release.gpg Release
