#!/bin/sh
# Builds dist/sharppaw_VERSION_all.deb and dist/sharppaw-VERSION-1.noarch.rpm.
# Needs dpkg-deb, rpmbuild (Ubuntu: sudo apt install rpm), Node.js and npm ci.
set -eu
cd "$(dirname "$0")/.."
version=$(sed -n 's/.*"version": "\(.*\)".*/\1/p' package.json)
about="Laser dot mouse pointer chased by an animated kitten"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
root=$work/root
ext=$root/usr/share/gnome-shell/extensions/sharppaw@sharathspawar.github.io
classic=$root/usr/share/gnome-shell/extensions/sharppaw-classic@sharathspawar.github.io
mkdir -p dist

install -Dm755 linux/sharppaw "$root/usr/bin/sharppaw"
install -Dm644 linux/sharppaw.desktop "$root/usr/share/applications/sharppaw.desktop"
install -Dm644 linux/sharppaw-login.desktop "$root/etc/xdg/autostart/sharppaw-login.desktop"
install -Dm644 assets/icon.png "$root/usr/share/icons/hicolor/256x256/apps/sharppaw.png"
install -Dm644 LICENSE "$root/usr/share/doc/sharppaw/copyright"
install -Dm644 -t "$ext" extension.js metadata.json
install -Dm644 -t "$ext/src" src/*.js
install -Dm644 -t "$root/usr/share/sharppaw/src" src/*.js
node linux/classic/build.js extension.js "$work/classic/extension.js"
node linux/classic/build.js linux/overlay.js "$work/classic/overlay-classic.js"
install -Dm644 -t "$classic" "$work/classic/extension.js" linux/classic/metadata.json
install -Dm644 -t "$root/usr/share/sharppaw/linux" linux/overlay.js linux/hide-pointer.py "$work/classic/overlay-classic.js"

cp -r "$root" "$work/deb"
mkdir "$work/deb/DEBIAN"
cat > "$work/deb/DEBIAN/control" <<END
Package: sharppaw
Version: $version
Architecture: all
Maintainer: Sharath S Pawar <84538208+sharathspawar@users.noreply.github.com>
Depends: gjs, gir1.2-gtk-3.0, libglib2.0-bin, libxfixes3, python3
Section: x11
Priority: optional
Homepage: https://github.com/sharathspawar/SharpPaw
Description: $about
END
# xz, because Debian 11 cannot open the newer zstd
dpkg-deb -Zxz --root-owner-group --build "$work/deb" "dist/sharppaw_${version}_all.deb"

cat > "$work/sharppaw.spec" <<END
Name: sharppaw
Version: $version
Release: 1
Summary: $about
License: See /usr/share/doc/sharppaw/copyright
URL: https://github.com/sharathspawar/SharpPaw
BuildArch: noarch
Requires: gjs, gtk3, glib2, libXfixes, python3
%description
$about.
%install
cp -r "$root/." "%{buildroot}/"
%files
/etc/xdg/autostart/sharppaw-login.desktop
/usr/bin/sharppaw
/usr/share/applications/sharppaw.desktop
/usr/share/icons/hicolor/256x256/apps/sharppaw.png
/usr/share/doc/sharppaw
/usr/share/gnome-shell/extensions/sharppaw@sharathspawar.github.io
/usr/share/gnome-shell/extensions/sharppaw-classic@sharathspawar.github.io
/usr/share/sharppaw
END
rpmbuild -bb --quiet --define "_topdir $work/rpm" --define "_rpmdir $PWD/dist" \
  --define "_rpmfilename %%{NAME}-%%{VERSION}-%%{RELEASE}.%%{ARCH}.rpm" "$work/sharppaw.spec"
ls -l dist
