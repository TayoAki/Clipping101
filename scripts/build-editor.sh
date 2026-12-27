#!/usr/bin/env bash
# Builds FilmCraft (https://github.com/storytold/filmcraft) for the browser and installs it under public/editor,
# where the studio embeds it. Needs Rust; the first build takes a while.
set -euo pipefail

REV="4ef95a732e822f78ff1aef9b28add26af7b1e263"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/.editor-build/filmcraft"
OUT="$ROOT/public/editor"

command -v cargo >/dev/null || { echo "Rust is required: https://rustup.rs" >&2; exit 1; }

if [ ! -d "$SRC/.git" ]; then
  mkdir -p "$(dirname "$SRC")"
  git clone https://github.com/storytold/filmcraft.git "$SRC"
fi
git -C "$SRC" fetch --quiet origin
git -C "$SRC" checkout --quiet "$REV"

rustup target add wasm32-unknown-unknown
# The CLI must match the wasm-bindgen crate version the app is built against.
VERSION="$(grep -A1 '^name = "wasm-bindgen"$' "$SRC/Cargo.lock" | sed -n 's/^version = "\(.*\)"$/\1/p')"
wasm-bindgen --version 2>/dev/null | grep -q "$VERSION" || cargo install wasm-bindgen-cli --version "$VERSION" --locked

(cd "$SRC" && cargo xtask web)

mkdir -p "$OUT"
cp -R "$SRC/target/web/dist/." "$OUT/"
cp "$SRC/LICENSE-MIT" "$SRC/LICENSE-APACHE" "$SRC/NOTICE" "$SRC/ATTRIBUTION.md" "$OUT/"
echo "Editor installed in $OUT"
