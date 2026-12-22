package contract

import (
	"os"
	"testing"
)

func BenchmarkScan(b *testing.B) {
	data, err := os.ReadFile("../../examples/sum.ts")
	if err != nil {
		b.Fatal(err)
	}
	source := string(data)
	b.SetBytes(int64(len(data)))
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		var r Report
		r.Scan("sum.ts", source, 1, "")
		if len(r.Functions) != 1 {
			b.Fatal(r.Issues)
		}
	}
}
