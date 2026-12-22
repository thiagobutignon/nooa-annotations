//go:build js && wasm

package main

import (
	"encoding/json"
	"github.com/thiagobutignon/nooa-annotations/internal/contract"
	"syscall/js"
)

func main() {
	js.Global().Set("nooaReview", js.FuncOf(func(_ js.Value, args []js.Value) any {
		data, _ := json.Marshal(contract.Review(args[0].String()))
		return string(data)
	}))
	select {}
}
