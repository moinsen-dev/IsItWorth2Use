#!/bin/sh
# IsItWorth2Use personal workbench. Run as your own user, never with sudo.
set -eu
umask 077

fail() { printf '%s\n' "Installation stopped. $*" >&2; exit 1; }

download() {
  curl -q --proto '=https' --proto-redir '=https' --connect-timeout 15 --max-time 300 \
    --retry 2 -fsSL "$1" -o "$2" || fail "Could not download $1"
  if command -v sha256sum >/dev/null 2>&1; then
    actual=$(sha256sum < "$2")
  else
    actual=$(shasum -a 256 < "$2")
  fi
  [ "${actual%% *}" = "$3" ] || fail "SHA-256 mismatch for $1. No update was activated."
}

install() {
  case "${1:-}" in
    --no-start|'') ;;
    *) fail "Usage: sh install.sh [--no-start]" ;;
  esac
  [ "$(id -u)" != 0 ] || fail "Use a regular account. No administrator access is needed."
  case "${HOME:-}" in /*) ;; *) fail "A user home directory is required." ;; esac
  for tool in curl tar mktemp diff; do
    command -v "$tool" >/dev/null 2>&1 || fail "$tool is required."
  done
  command -v sha256sum >/dev/null 2>&1 || command -v shasum >/dev/null 2>&1 || fail "Install sha256sum or shasum."
  case "$(uname -s)-$(uname -m)" in
    Darwin-arm64) platform=darwin-arm64; node_sha=e7131995759b61a0170b646010d2ad35a5d37b4cb0d471f3e8317eac6f742f3d ;;
    Darwin-x86_64) platform=darwin-x64; node_sha=c53383238206b9ae4db23c5d8a63645e2e753bec8ab51a49cc81939aa64e9422 ;;
    Linux-aarch64|Linux-arm64) platform=linux-arm64; node_sha=8bd3dc69eee8f3f226315a80d7d1d4faccf217a4c8fae500168ac2e38f3bdba3 ;;
    Linux-x86_64) platform=linux-x64; node_sha=c54118104acc524633b5abe106bbf44a53126ec8b4e5fa105cb92b5d7de8a1a1 ;;
    *) fail "Supported platforms are macOS and Linux on x64 or arm64." ;;
  esac
  root="$HOME/.isitworth2use"
  bin="$HOME/.local/bin"
  launcher="$bin/isitworth2use"
  [ ! -L "$root" ] || fail "$root must not be a symbolic link."
  if [ -e "$launcher" ] || [ -L "$launcher" ]; then
    [ ! -L "$launcher" ] && [ -f "$launcher" ] && grep -qx '# IsItWorth2Use managed launcher' "$launcher" ||
      fail "An unrelated file already exists at $launcher."
  fi
  if [ -e "$root" ] && [ ! -f "$root/.workbench" ]; then
    fail "Unrecognized directory at $root. Nothing has been overwritten."
  fi
  mkdir -p "$root" "$bin"
  : > "$root/.workbench"
  [ ! -L "$root/releases" ] || fail "The releases directory must not be a symbolic link."
  mkdir -p "$root/releases"
  stage=$(mktemp -d "$root/.install.XXXXXXXX")
  trap 'rm -rf "$stage"' EXIT
  trap 'exit 1' HUP INT TERM
  version='@VERSION@'
  sha='@SHA256@'
  release="$version-@SHORT@"
  destination="$root/releases/$release"
  printf 'Installing IsItWorth2Use %s for this account…\n' "$version"
  download "https://isitworth2use.moinsen.dev/downloads/isitworth2use-$version.tar.gz" "$stage/app.tar.gz" "$sha"
  mkdir "$stage/app"
  tar -xzf "$stage/app.tar.gz" -C "$stage/app"
  check='const [v,m]=process.versions.node.split(".").map(Number); if(v<22 || (v===22 && m<18) || !require("node:sqlite").DatabaseSync) process.exit(1)'
  if ! node --no-warnings -e "$check" >/dev/null 2>&1; then
    printf 'Installing a private Node.js runtime for %s…\n' "$platform"
    download "https://nodejs.org/dist/v22.23.5/node-v22.23.5-$platform.tar.gz" "$stage/node.tar.gz" "$node_sha"
    mkdir "$stage/app/node"
    tar -xzf "$stage/node.tar.gz" -C "$stage/app/node" --strip-components=1
    "$stage/app/node/bin/node" --no-warnings -e "$check" || fail "The downloaded Node.js runtime cannot run on this system."
    release="$release-$platform"
    destination="$root/releases/$release"
  fi
  if [ -e "$destination" ] || [ -L "$destination" ]; then
    [ ! -L "$destination" ] && diff -qr "$stage/app" "$destination" >/dev/null ||
      fail "The existing release differs from the verified download. Your data was left untouched."
  else
    mv "$stage/app" "$destination"
  fi
  # The launcher's atomic replacement is the activation point. Data lives outside releases.
  tmp=$(mktemp "$bin/.isitworth2use.XXXXXXXX")
  trap 'rm -rf "$stage"; rm -f "$tmp"' EXIT
  printf '%s\n' '#!/bin/sh' '# IsItWorth2Use managed launcher' "release='$release'" > "$tmp"
  cat >> "$tmp" <<'LAUNCH'
set -eu
umask 077
app="$HOME/.isitworth2use/releases/$release"
if [ -x "$app/node/bin/node" ]; then PATH="$app/node/bin:$PATH"; export PATH; fi
export LAB_HOME="${LAB_HOME:-$HOME/.isitworth2use/lab}"
case "${1:-start}" in
  start) exec node "$app/src/server.mjs" ;;
  --open-community) exec node "$app/src/server.mjs" --open-community ;;
  prepare) shift; exec node "$app/runner/prepare.mjs" "$@" ;;
  mcp) exec node "$app/src/mcp.mjs" ;;
  --version) cat "$app/VERSION" ;;
  *) echo 'Usage: isitworth2use [start | prepare [--nakama] | mcp | --version]' >&2; exit 1 ;;
esac
LAUNCH
  chmod 700 "$tmp"
  mv -f "$tmp" "$launcher"
  rm -rf "$stage"
  trap - EXIT HUP INT TERM
  printf 'Installed. Start again with: ~/.local/bin/isitworth2use\n'
  printf 'For trials, install Git and Python 3. Start Docker for practical tests and prepare missing images from the trial report.\n'
  printf 'Sharing is optional. Review Settings → Community sharing before contributing.\n'
  if [ "${1:-}" != --no-start ]; then
    printf 'Press Ctrl+C to stop the local workbench.\n'
    exec "$launcher" --open-community
  fi
}
install "$@"
