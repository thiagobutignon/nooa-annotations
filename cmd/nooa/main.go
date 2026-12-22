package main

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	"github.com/thiagobutignon/nooa-annotations/internal/contract"
)

const usage = `nooa scan|test|verify|diagram [--json] <file.ts|directory>...
nooa scan|diff [--json] -     read TypeScript or unified diff on stdin
nooa search [--json] <terms>  query the public npm registry
nooa guide [--json]           instructions for AI agents

scan, diff and diagram are static. test imports trusted TypeScript in Node.
verify also checks annotated finite domains using Java and TLA2TOOLS_JAR.`

//go:embed guide.md
var guide string

func read(r *contract.Report, paths []string) {
	seen := map[string]bool{}
	for _, root := range paths {
		if root == "-" {
			data, err := io.ReadAll(os.Stdin)
			if err != nil {
				r.Problem(root, 1, err.Error())
			} else {
				r.Scan(root, string(data), 1, "")
			}
			continue
		}
		err := filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
			if err != nil {
				return err
			}
			if d.IsDir() {
				if path != root && (strings.HasPrefix(d.Name(), ".") || d.Name() == "node_modules" || d.Name() == "dist" || d.Name() == "vendor") {
					return filepath.SkipDir
				}
				return nil
			}
			if !strings.HasSuffix(path, ".ts") || strings.HasSuffix(path, ".d.ts") || !d.Type().IsRegular() {
				return nil
			}
			abs, err := filepath.Abs(path)
			if err != nil {
				return err
			}
			if seen[abs] {
				return nil
			}
			seen[abs] = true
			data, err := os.ReadFile(path)
			if err != nil {
				return err
			}
			r.Scan(path, string(data), 1, "")
			return nil
		})
		if err != nil {
			r.Problem(root, 1, err.Error())
		}
	}
}

func diagram(r contract.Report) string {
	var b strings.Builder
	b.WriteString("flowchart LR\n")
	for i, f := range r.Functions {
		fmt.Fprintf(&b, "  f%d[\"%s\"] --> c%d[\"%d cases\"]\n", i, f.Name, i, len(f.Cases))
		fmt.Fprintf(&b, "  f%d --> o%d[\"%s\"]\n", i, i, f.Origin)
		if m := f.Model; m != nil {
			fmt.Fprintf(&b, "  f%d --> t%d[\"TLC %s · %d..%d\"]\n", i, i, m.Path, m.Min, m.Max)
		}
	}
	return b.String()
}

func main() { os.Exit(run(os.Args[1:])) }
func run(args []string) int {
	if len(args) == 0 || args[0] == "--help" || args[0] == "help" {
		fmt.Println(usage)
		return 0
	}
	cmd := args[0]
	var paths []string
	machine := false
	for _, s := range args[1:] {
		if s == "--json" {
			machine = true
		} else {
			paths = append(paths, s)
		}
	}
	enc := json.NewEncoder(os.Stdout)
	r := contract.Report{Functions: []contract.Function{}, Issues: []contract.Issue{}}
	switch cmd {
	case "search":
		return search(paths, machine)
	case "guide":
		if machine {
			enc.Encode(map[string]string{"guide": guide, "usage": usage})
		} else {
			fmt.Print(guide)
		}
		return 0
	case "diff":
		data, err := io.ReadAll(os.Stdin)
		if err != nil {
			r.Problem("-", 1, err.Error())
		} else {
			r = contract.Review(string(data))
		}
	case "scan", "test", "verify", "diagram":
		if len(paths) == 0 {
			paths = []string{"."}
		}
		for _, p := range paths {
			if p == "-" && (cmd == "test" || cmd == "verify") {
				r.Problem(p, 1, "execution requires files")
				break
			}
		}
		if len(r.Issues) == 0 {
			read(&r, paths)
		}
		if (cmd == "test" || cmd == "verify") && len(r.Issues) == 0 {
			if len(r.Functions) == 0 {
				r.Problem("-", 1, "no @nooa functions found")
			} else if err := execute(&r, cmd == "verify"); err != nil {
				r.Problem("-", 1, err.Error())
			}
		}
	default:
		fmt.Fprintln(os.Stderr, usage)
		return 2
	}
	if machine {
		out := struct {
			contract.Report
			Command string `json:"command"`
			OK      bool   `json:"ok"`
			Diagram string `json:"diagram,omitempty"`
		}{Report: r, Command: cmd, OK: len(r.Issues) == 0}
		if cmd == "diagram" {
			out.Diagram = diagram(r)
		}
		if err := enc.Encode(out); err != nil {
			return 2
		}
	} else {
		if cmd == "diagram" {
			fmt.Print(diagram(r))
		} else {
			for _, f := range r.Functions {
				fmt.Printf("%s:%d %s %s · %s · %d cases\n", f.File, f.Line, f.Change, f.Signature, f.Origin, len(f.Cases))
				for _, c := range f.Cases {
					if c.Status != "" {
						fmt.Printf("  %s %v → %v\n", c.Status, c.Args, c.Actual)
					}
				}
				if m := f.Model; m != nil && m.Status != "" {
					fmt.Printf("  TLC %s · %d samples\n", m.Status, m.Samples)
					if m.Status == "failed" {
						fmt.Fprintln(os.Stderr, m.Log)
					}
				}
			}
		}
		for _, e := range r.Issues {
			fmt.Fprintf(os.Stderr, "%s:%d: %s\n", e.File, e.Line, e.Message)
		}
	}
	if len(r.Issues) > 0 {
		return 1
	}
	return 0
}
