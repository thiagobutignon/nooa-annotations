package main

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/thiagobutignon/nooa-annotations/internal/contract"
)

//go:embed runner.mjs
var runner string

//go:embed component.mjs
var componentRunner string

//go:embed coverage.mjs
var coverageRunner string

type outcome struct {
	DurationMS *float64
	SetupMS    *float64
	Workers    int
	Coverage   *contract.Coverage
	Cases      []struct {
		DurationMS *float64
		FailedStep int
		Actual     any
		Status     string
		Error      string
	}
	Samples [][3]int
	Error   string
}

type batchResult struct {
	Results  []outcome
	Coverage *coverageReport
	Error    string
}

func execute(r *contract.Report, verify bool, files []string) (*coverageReport, error) {
	var response batchResult
	err := runBatch(r, verify, files, &response)
	return response.Coverage, err
}

func runBatch(r *contract.Report, verify bool, files []string, response *batchResult) error {
	work, err := os.MkdirTemp("", "nooa-*")
	if err != nil {
		return err
	}
	defer os.RemoveAll(work)
	batch := append([]contract.Function(nil), r.Functions...)
	if !verify {
		for i := range batch {
			batch[i].Model = nil
		}
	}
	data, err := json.Marshal(map[string]any{"functions": batch, "files": files})
	if err != nil {
		return err
	}
	limit := 30 * time.Second
	program := runner
	for _, f := range batch {
		if f.Component {
			limit += time.Duration(max(120, len(f.Cases))) * time.Second
			program = componentRunner + "\n" + runner
		}
	}
	if len(files) > 0 {
		program = coverageRunner + "\n" + program
	}
	// Avoid Windows command-line length limits and keep results separate
	// from application logs without inheriting Unix file descriptors.
	script := filepath.Join(work, "runner.mjs")
	if err := os.WriteFile(script, []byte(program), 0600); err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), limit)
	defer cancel()
	cmd := exec.CommandContext(ctx, "node", script)
	cmd.Stdin = bytes.NewReader(data)
	cmd.Stdout = os.Stderr
	cmd.Stderr = os.Stderr
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("TypeScript runner: %w", err)
	}
	output, err := os.Open(filepath.Join(work, "results.json"))
	if err != nil {
		return fmt.Errorf("runner output: %w", err)
	}
	defer output.Close()
	if err := json.NewDecoder(output).Decode(response); err != nil {
		return fmt.Errorf("runner output: %w", err)
	}
	if response.Error != "" {
		return fmt.Errorf("coverage: %s", response.Error)
	}
	results := response.Results
	if len(results) != len(batch) {
		return fmt.Errorf("incomplete runner output")
	}
	for i, res := range results {
		f := &r.Functions[i]
		f.Coverage = res.Coverage
		f.DurationMS, f.SetupMS, f.Workers = res.DurationMS, res.SetupMS, res.Workers
		for j, c := range f.Cases {
			if j >= len(res.Cases) {
				break
			}
			got := res.Cases[j]
			f.Cases[j].Status = got.Status
			f.Cases[j].DurationMS = got.DurationMS
			f.Cases[j].FailedStep = got.FailedStep
			f.Cases[j].Actual = got.Actual
			f.Cases[j].Error = got.Error
			if got.Status != "passed" {
				detail := fmt.Sprintf("expected %v, got %v", c.Expected, got.Actual)
				if got.Error != "" {
					detail = got.Error
				}
				line := f.Line
				if c.Line != 0 {
					line = c.Line
				}
				r.Problem(f.File, line, fmt.Sprintf("%s%v: %s", f.Name, c.Args, detail))
			}
		}
		if res.Error != "" {
			r.Problem(f.File, f.Line, res.Error)
			continue
		}
		if len(res.Cases) != len(f.Cases) {
			return fmt.Errorf("incomplete case results")
		}
		if verify && f.Model != nil {
			start := time.Now()
			f.Model.Status = "error"
			if err := checkModel(*f, res.Samples); err != nil {
				r.Problem(f.File, f.Line, err.Error())
			} else {
				f.Model.Status = "passed"
			}
			f.Model.DurationMS = elapsedMS(start)
		}
	}
	return nil
}

var moduleName = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9_]*$`)

// A standalone editor starts the CLI beside the file. Keep the original
// Node working directory, but also look for tools at the nearest Git root.
// A .git file marks the boundary in linked worktrees.
func toolDirs(file string) ([]string, error) {
	cwd, err := os.Getwd()
	if err != nil {
		return nil, err
	}
	dirs := []string{filepath.Join(cwd, ".tools")}
	source, err := filepath.Abs(file)
	if err != nil {
		return nil, err
	}
	for dir := filepath.Dir(source); ; dir = filepath.Dir(dir) {
		if _, err := os.Stat(filepath.Join(dir, ".git")); err == nil {
			if dir != cwd {
				dirs = append(dirs, filepath.Join(dir, ".tools"))
			}
			break
		}
		if dir == filepath.Dir(dir) {
			break
		}
	}
	return dirs, nil
}

func tlcTools(file string) (string, string, error) {
	dirs, err := toolDirs(file)
	if err != nil {
		return "", "", err
	}
	jar := os.Getenv("TLA2TOOLS_JAR")
	java := ""
	for _, dir := range dirs {
		if jar == "" {
			path := filepath.Join(dir, "tla2tools.jar")
			if info, err := os.Stat(path); err == nil && info.Mode().IsRegular() {
				jar = path
			}
		}
		if java == "" {
			path := filepath.Join(dir, "jre", "Contents", "Home", "bin", "java")
			if info, err := os.Stat(path); err == nil && info.Mode().IsRegular() {
				java = path
			}
		}
	}
	if jar == "" {
		return "", "", fmt.Errorf("TLC unavailable: run make tlc at the project root or set TLA2TOOLS_JAR")
	}
	jar, err = filepath.Abs(jar)
	if err != nil {
		return "", "", err
	}
	if info, err := os.Stat(jar); err != nil || !info.Mode().IsRegular() {
		return "", "", fmt.Errorf("TLC unavailable: check TLA2TOOLS_JAR (%s)", jar)
	}
	if java == "" {
		java = "java"
	}
	return jar, java, nil
}

func checkModel(f contract.Function, samples [][3]int) error {
	m := f.Model
	jar, java, err := tlcTools(f.File)
	if err != nil {
		return err
	}
	// Built-in rules fit directly inside the temporary TLC harness.
	preamble := "EXTENDS Integers\nExpected(a, b) == " + m.Expected()
	files := map[string]string{}
	if m.Path != "" {
		name := strings.TrimSuffix(filepath.Base(m.Path), ".tla")
		if !moduleName.MatchString(name) || name == "NooaCheck" {
			return fmt.Errorf("invalid TLA+ module name")
		}
		spec, err := os.ReadFile(filepath.Join(filepath.Dir(f.File), m.Path))
		if err != nil {
			return err
		}
		files[name+".tla"] = string(spec)
		preamble = "EXTENDS " + name
	}
	dir, err := os.MkdirTemp("", "nooa-tlc-*")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	width := m.Max - m.Min + 1
	count := width * width
	next := "UNCHANGED sample"
	if len(m.States) > 0 {
		count = len(m.States) * len(m.Events)
		next = `sample' \in Samples /\ sample'[1] = sample[3]`
	}
	if len(samples) != count {
		return fmt.Errorf("incomplete TLC samples")
	}
	m.Samples = len(samples)
	var tuples []string
	for index, s := range samples {
		if len(m.States) > 0 {
			if s[0] != index/len(m.Events) || s[1] != index%len(m.Events) || s[2] < 0 || s[2] >= len(m.States) {
				return fmt.Errorf("invalid state transition")
			}
			tuples = append(tuples, fmt.Sprintf("<<%q, %q, %q>>", m.States[s[0]], m.Events[s[1]], m.States[s[2]]))
			continue
		}
		tuples = append(tuples, fmt.Sprintf("<<%d, %d, %d>>", s[0], s[1], s[2]))
	}
	files["NooaCheck.tla"] = fmt.Sprintf(`---- MODULE NooaCheck ----
%s
VARIABLE sample
Samples == {%s}
Init == sample \in Samples
Next == %s
Conforms == sample[3] = Expected(sample[1], sample[2])
====
`, preamble, strings.Join(tuples, ",\n            "), next)
	files["NooaCheck.cfg"] = "INIT Init\nNEXT Next\nINVARIANT Conforms\n"
	for file, content := range files {
		if err := os.WriteFile(filepath.Join(dir, file), []byte(content), 0600); err != nil {
			return err
		}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, java, "-XX:+UseParallelGC", "-Xmx512m", "-cp", jar, "tlc2.TLC", "-workers", "1", "NooaCheck")
	cmd.Dir = dir
	log, err := cmd.CombinedOutput()
	m.Log = string(log)
	if err != nil {
		if strings.Contains(m.Log, "Invariant Conforms is violated") {
			m.Status = "failed"
			return fmt.Errorf("TLC %s: invariant violated (see TLC log)", m.Label())
		}
		return fmt.Errorf("TLC %s: verification could not complete: %w", m.Label(), err)
	}
	if !strings.Contains(m.Log, "Model checking completed. No error has been found") {
		return fmt.Errorf("TLC did not report a successful check")
	}
	return nil
}
