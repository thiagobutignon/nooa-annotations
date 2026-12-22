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

const usage = `nooa scan|test|verify|diagram [--json] <file.ts|file.tsx|directory>...
nooa scan|diff [--json] -     read TypeScript or unified diff on stdin
nooa search [--json] <terms>  query the public npm registry
nooa scan --json --graph      include graph data in a report
nooa guide [--json]           instructions for AI agents

scan, diff and diagram are static. test runs trusted TypeScript in Node and components in Chromium.
verify also checks annotated finite domains using Java and TLA2TOOLS_JAR.`

//go:embed guide.md
var guide string

func read(r *contract.Report, paths []string, verify bool) {
	seen := map[string]bool{}
	var policies []string
	for i := 0; i < len(paths); i++ {
		root := paths[i]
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
			if !contract.IsSource(path) || !d.Type().IsRegular() {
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
			start := len(r.Functions)
			r.Scan(path, string(data), 1, "")
			if verify {
				for _, f := range r.Functions[start:] {
					if f.Policy != "" {
						policy := filepath.Join(filepath.Dir(path), f.Policy)
						paths = append(paths, policy)
						policies = append(policies, policy)
					}
				}
			}
			return nil
		})
		if err != nil {
			r.Problem(root, 1, err.Error())
		}
	}
	for _, path := range policies {
		abs, _ := filepath.Abs(path)
		found := false
		for _, f := range r.Functions {
			file, _ := filepath.Abs(f.File)
			if file == abs && f.Model != nil {
				found = true
				break
			}
		}
		if !found {
			r.Problem(path, 1, "Policy requires a TLC annotation")
		}
	}
}

func main() { os.Exit(run(os.Args[1:])) }
func run(args []string) int {
	if len(args) == 0 || args[0] == "--help" || args[0] == "help" {
		fmt.Println(usage)
		return 0
	}
	cmd := args[0]
	var paths []string
	machine, graphs := false, false
	for _, s := range args[1:] {
		if s == "--json" {
			machine = true
		} else if s == "--graph" {
			graphs = true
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
			read(&r, paths, cmd == "verify")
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
	if cmd == "diagram" || graphs {
		r.AddGraphs()
	} else if machine {
		// Keep the default agent response compact. --graph includes the parsed steps.
		for _, f := range r.Functions {
			for i := range f.Cases {
				f.Cases[i].Steps = nil
			}
		}
	}
	if machine {
		out := struct {
			contract.Report
			Command string `json:"command"`
			OK      bool   `json:"ok"`
			Diagram string `json:"diagram,omitempty"`
		}{Report: r, Command: cmd, OK: len(r.Issues) == 0}
		if cmd == "diagram" {
			out.Diagram = r.Mermaid()
		}
		if err := enc.Encode(out); err != nil {
			return 2
		}
	} else {
		if cmd == "diagram" {
			fmt.Print(r.Mermaid())
		} else {
			for _, f := range r.Functions {
				fmt.Printf("%s:%d %s %s · %s · %d cases\n", f.File, f.Line, f.Change, f.Signature, f.Origin, len(f.Cases))
				for _, c := range f.Cases {
					if c.Status != "" {
						fmt.Printf("  %s %v → %v\n", c.Status, c.Args, c.Actual)
					}
				}
				if cov := f.Coverage; cov != nil {
					fmt.Printf("  V8 %d/%d mapped lines · missed %v\n", cov.Covered, cov.Total, cov.Missed)
				}
				if m := f.Model; m != nil && m.Status != "" {
					fmt.Printf("  TLC %s · %d samples\n", m.Status, m.Samples)
					if m.Status != "passed" && m.Log != "" {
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
