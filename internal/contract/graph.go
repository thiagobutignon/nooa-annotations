package contract

import (
	"bytes"
	"encoding/json"
	"fmt"
	"strings"
)

// Each input maps to a case by position and to a distinct expected output by
// index. The CLI and both viewers consume the same topology.
type Graph struct {
	Inputs  []string `json:"inputs"`
	Outputs []string `json:"outputs"`
	Routes  []int    `json:"routes"`
}

func literal(v any) string {
	var b bytes.Buffer
	encoder := json.NewEncoder(&b)
	encoder.SetEscapeHTML(false)
	_ = encoder.Encode(v)
	return strings.TrimSuffix(b.String(), "\n")
}

func (r *Report) AddGraphs() {
	for i := range r.Functions {
		f := &r.Functions[i]
		g := &Graph{}
		outputs := map[string]int{}
		for _, c := range f.Cases {
			args := literal(c.Args)
			input := args[1 : len(args)-1]
			label := literal(c.Expected)
			if f.Component {
				input = c.Args[0].(string)
				label = c.Expected.(string)
			}
			index, exists := outputs[label]
			if !exists {
				index = len(g.Outputs)
				outputs[label] = index
				g.Outputs = append(g.Outputs, label)
			}
			g.Inputs = append(g.Inputs, input)
			g.Routes = append(g.Routes, index)
		}
		f.Graph = g
	}
}

// Encode punctuation that could close a Mermaid node or start HTML.
var escapeLabel = strings.NewReplacer("#", "#35;", `"`, "#quot;", "<", "#60;", ">", "#62;", "&", "#38;", "\x60", "#96;")

func (r Report) Mermaid() string {
	var b strings.Builder
	b.WriteString("flowchart LR\n")
	for i, f := range r.Functions {
		fmt.Fprintf(&b, "  f%d[\"%s\"] --> c%d[\"%d cases\"]\n", i, f.Name, i, len(f.Cases))
		fmt.Fprintf(&b, "  f%d --> o%d[\"%s\"]\n", i, i, f.Origin)
		if m := f.Model; m != nil {
			fmt.Fprintf(&b, "  f%d --> t%d[\"TLC %s · %s\"]\n", i, i, m.Label(), m.Domain())
		}
		ids := make([][]string, len(f.Graph.Outputs))
		for j, in := range f.Graph.Inputs {
			dst := f.Graph.Routes[j]
			ids[dst] = append(ids[dst], fmt.Sprint(j+1))
			fmt.Fprintf(&b, "  i%d_%d[\"(%s)\"] -->|%d| f%d\n", i, j, escapeLabel.Replace(in), j+1, i)
		}
		for j, out := range f.Graph.Outputs {
			fmt.Fprintf(&b, "  f%d -->|%s| r%d_%d[\"%s\"]\n", i, strings.Join(ids[j], ", "), i, j, escapeLabel.Replace(out))
		}
	}
	return b.String()
}
