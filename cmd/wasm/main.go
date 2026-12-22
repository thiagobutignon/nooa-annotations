//go:build js && wasm

package main

import (
	"encoding/json"
	"github.com/thiagobutignon/nooa-annotations/internal/contract"
	"syscall/js"
)

func main() {
	js.Global().Set("nooaReview", js.FuncOf(func(_ js.Value, args []js.Value) any {
		report := contract.Review(args[0].String())
		report.AddGraphs()
		data, _ := json.Marshal(report)
		return string(data)
	}))
	select {}
}
