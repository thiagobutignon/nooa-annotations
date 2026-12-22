#!/bin/sh
set -eu

# Stage only the VSIX payload so the host's native CLI stays untouched.
root=$PWD
out="$root/dist/windows"
stage=$(mktemp -d "$root/dist/vsix.XXXXXX")
trap 'rm -rf "$stage"' EXIT
mkdir -p "$stage/bin" "$stage/out" "$stage/ui" "$out"
(
  cd extensions/vscode
  cp .vscodeignore package.json README.md snippet.json react.json "$stage/"
  cp bin/GO-LICENSE "$stage/bin/"
  cp out/extension.js "$stage/out/"
  cp ui/ui.js ui/ui.css "$stage/ui/"
)

for arch in amd64 arm64; do
  target=win32-arm64
  if [ "$arch" = amd64 ]; then target=win32-x64; fi
  CGO_ENABLED=0 GOOS=windows GOARCH="$arch" go build -trimpath -ldflags="-s -w" -o "$stage/bin/nooa.exe" ./cmd/nooa
  (
    cd "$stage"
    "$root/node_modules/.bin/vsce" package --target "$target" --no-dependencies --skip-license --out "$out/nooa-$target.vsix"
  )
done

cp dist/nooa-chrome.zip "$out/"
cd "$out"
shasum -a 256 nooa-win32-x64.vsix nooa-win32-arm64.vsix nooa-chrome.zip > SHA256SUMS
