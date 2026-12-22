export PATH := $(CURDIR)/.tools/go/bin:$(CURDIR)/.tools/jre/Contents/Home/bin:$(PATH)
GO := go
TARGET := $(shell $(GO) env GOOS)-$(shell $(GO) env GOARCH | sed s/amd64/x64/)

.PHONY: build cli extensions test verify package package-windows
build: cli extensions

cli:
	mkdir -p dist
	$(GO) build -trimpath -ldflags="-s -w" -o dist/nooa ./cmd/nooa

extensions: cli
	mkdir -p extensions/vscode/bin extensions/vscode/ui extensions/chrome/ui
	cp dist/nooa extensions/vscode/bin/
	cp "$$($(GO) env GOROOT)/LICENSE" extensions/vscode/bin/GO-LICENSE
	cp extensions/shared/* extensions/vscode/ui/
	cp extensions/shared/* extensions/chrome/ui/
	GOOS=js GOARCH=wasm $(GO) build -trimpath -ldflags="-s -w" -o extensions/chrome/nooa.wasm ./cmd/wasm
	cp "$$($(GO) env GOROOT)/lib/wasm/wasm_exec.js" extensions/chrome/
	cp "$$($(GO) env GOROOT)/LICENSE" extensions/chrome/GO-LICENSE
	./node_modules/.bin/tsc -p extensions/vscode

test: build
	$(GO) test ./...
	node --test scripts/*.test.mjs

verify: cli
	./dist/nooa verify examples

dist/nooa-chrome.zip dist/windows/nooa-chrome.zip: build
	mkdir -p "$(@D)"
	rm -f "$@"
	cd extensions/chrome && zip -qX "../../$@" manifest.json background.js panel.js panel.html nooa.wasm wasm_exec.js GO-LICENSE ui/ui.js ui/ui.css

package-windows: dist/windows/nooa-chrome.zip
	sh scripts/package-windows.sh

package: dist/nooa-chrome.zip
	cd extensions/vscode && ../../node_modules/.bin/vsce package --target $(TARGET) --no-dependencies --allow-missing-repository --skip-license --out ../../dist/nooa-$(TARGET).vsix
	cp extensions/chrome/GO-LICENSE dist/
	cd dist && COPYFILE_DISABLE=1 tar -czf nooa-$(TARGET).tar.gz nooa GO-LICENSE
	cd dist && shasum -a 256 nooa-$(TARGET).tar.gz nooa-$(TARGET).vsix nooa-chrome.zip > SHA256SUMS

.PHONY: tlc
tlc:
	mkdir -p .tools
	curl -fLsS --retry 2 https://github.com/tlaplus/tlaplus/releases/download/v1.8.0/tla2tools.jar -o .tools/tla2tools.jar.tmp
	echo "b6cd3c359d6b9f5ee8af6699fb8e0e87606cbbff644954fbe79fd8f4b68da6f7  .tools/tla2tools.jar.tmp" | shasum -a 256 -c -
	mv .tools/tla2tools.jar.tmp .tools/tla2tools.jar
