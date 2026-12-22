#!/usr/bin/env bash
set -euo pipefail

# Explicit baselines keep release compatibility tied to native runner evidence.
source /etc/os-release
case "${ID}:${VERSION_ID}" in
  ubuntu:22.04) fuse_package=libfuse2 ;;
  ubuntu:24.04) fuse_package=libfuse2t64 ;;
  *) echo "Linux native build dependencies support Ubuntu 22.04/24.04 runners" >&2; exit 1 ;;
esac
packages=(
  build-essential pkg-config libayatana-appindicator3-dev libatk1.0-dev
  libcairo2-dev libgdk-pixbuf-2.0-dev libglib2.0-dev libgtk-3-dev
  libpango1.0-dev librsvg2-dev libssl-dev libwebkit2gtk-4.1-dev libxdo-dev
  libsecret-1-dev libdbus-1-dev patchelf "$fuse_package" xvfb xauth
  dbus-x11 gnome-keyring libsecret-tools
)
# The runner's own mirror can crawl for an hour. Downloading apart from installing means that a slow download can be
# stopped safely, and the second try takes the packages from Ubuntu's main server.
fetch() {
  timeout --foreground "$1" sudo apt-get update -o Acquire::http::Timeout=20 -o Acquire::Retries=2 \
    && timeout --foreground "$1" sudo apt-get install --download-only --no-install-recommends -y \
      -o Acquire::http::Timeout=20 -o Acquire::Retries=2 "${packages[@]}"
}
if ! fetch 300; then
  echo "The package mirror is too slow, trying archive.ubuntu.com"
  sudo find /etc/apt -type f \( -name '*.list' -o -name '*.sources' -o -name 'apt-mirrors.txt' \) \
    -exec sed -i 's#http://azure\.archive\.ubuntu\.com#http://archive.ubuntu.com#g' {} +
  fetch 900
fi
sudo apt-get install --no-install-recommends -y "${packages[@]}"
