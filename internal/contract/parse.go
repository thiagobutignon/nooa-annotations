// Package contract reads the same annotation format in the CLI and the browser.
package contract

import (
	"encoding/json"
	"fmt"
	"math"
	"net/url"
	"regexp"
	"strings"
)

type Report struct {
	Functions []Function `json:"functions"`
	Issues    []Issue    `json:"issues"`
}

type Issue struct {
	File    string `json:"file"`
	Line    int    `json:"line"`
	Message string `json:"message"`
}

func (r *Report) Problem(file string, line int, msg string) {
	r.Issues = append(r.Issues, Issue{file, line, msg})
}

type Function struct {
	Suite         string    `json:"suite"`
	Workers       int       `json:"workers,omitempty"`
	SetupMS       *float64  `json:"setupMs,omitempty"`
	DurationMS    *float64  `json:"durationMs,omitempty"`
	Component     bool      `json:"component,omitempty"`
	Fixture       string    `json:"fixture,omitempty"`
	Policy        string    `json:"policy,omitempty"`
	Coverage      *Coverage `json:"coverage,omitempty"`
	File          string    `json:"file"`
	Line          int       `json:"line"`
	Change        string    `json:"change,omitempty"`
	Name          string    `json:"name"`
	Signature     string    `json:"signature"`
	Description   string    `json:"description"`
	Cases         []Case    `json:"cases"`
	Model         *Model    `json:"model,omitempty"`
	Origin        string    `json:"origin"`
	Alternatives  string    `json:"alternatives"`
	Reason        string    `json:"reason"`
	Source        string    `json:"source,omitempty"`
	Graph         *Graph    `json:"graph,omitempty"`
	ImportVisible *bool     `json:"importVisible,omitempty"`
}

type Case struct {
	DurationMS *float64 `json:"durationMs,omitempty"`
	FailedStep int      `json:"failedStep,omitempty"`
	Line       int      `json:"line,omitempty"`
	Steps      []Step   `json:"steps,omitempty"`
	Args       []any    `json:"args"`
	Expected   any      `json:"expected"`
	Actual     any      `json:"actual,omitempty"`
	Status     string   `json:"status,omitempty"`
	Error      string   `json:"error,omitempty"`
}

type Model struct {
	DurationMS *float64 `json:"durationMs,omitempty"`
	States     []string `json:"states,omitempty"`
	Events     []string `json:"events,omitempty"`
	Path       string   `json:"path,omitempty"`
	Rule       string   `json:"rule,omitempty"`
	Min        int      `json:"min"`
	Max        int      `json:"max"`
	Status     string   `json:"status,omitempty"`
	Samples    int      `json:"samples,omitempty"`
	Log        string   `json:"log,omitempty"`
}

const ident = "[a-zA-Z_$][a-zA-Z0-9_$]*"
const kind = "(int|number|string|boolean)"

var (
	sig          = regexp.MustCompile(`^(` + ident + `)\(([^()]*)\)\s*:\s*` + kind + `$`)
	param        = regexp.MustCompile(`^(` + ident + `)\s*:\s*` + kind + `$`)
	declaration  = regexp.MustCompile(`^\s*export\s+(?:const\s+(` + ident + `)\s*=\s*(?:async\s*)?|(?:async\s+)?function\s+(` + ident + `)\s*)\(([^()]*)\)`)
	origin       = regexp.MustCompile(`^(ai|human|library [@a-zA-Z0-9_./-]+)$`)
	directImport = regexp.MustCompile(`(?m)^\s*import\s+(?:[a-zA-Z0-9_$*,\s{}]+\s+from\s*)?["']([^"'\r\n]+)["']`)
	marker       = regexp.MustCompile(`(?m)^\s*\*?\s*@nooa\s*$`)
)

func scalar(v any, t string) bool {
	switch x := v.(type) {
	case string:
		return t == "string"
	case bool:
		return t == "boolean"
	case float64:
		return t == "number" || t == "int" && math.Trunc(x) == x && math.Abs(x) <= 9007199254740991
	}
	return false
}

// Decode a list with JSON's string escaping rules. A closing parenthesis in
// a quoted string (as in a phone number) must not terminate the list.
func values(s string) ([]any, string, error) {
	vals := []any{}
	if strings.HasPrefix(s, ")") {
		return vals, s[1:], nil
	}
	for {
		var v any
		d := json.NewDecoder(strings.NewReader(s))
		if err := d.Decode(&v); err != nil {
			return nil, "", err
		}
		vals = append(vals, v)
		s = strings.TrimSpace(s[d.InputOffset():])
		if strings.HasPrefix(s, ")") {
			return vals, s[1:], nil
		}
		if !strings.HasPrefix(s, ",") {
			return nil, "", fmt.Errorf("expected , or )")
		}
		s = s[1:]
	}
}

func parseCases(s string, types []string, result string) ([]Case, error) {
	var cases []Case
	for {
		if !strings.HasPrefix(s, "case(") {
			return nil, fmt.Errorf("expected case(...).expect(...)")
		}
		args, rest, err := values(s[5:])
		if err != nil || !strings.HasPrefix(rest, ".expect(") || len(args) != len(types) {
			return nil, fmt.Errorf("invalid case or arity: %s", s)
		}
		for i, t := range types {
			if !scalar(args[i], t) {
				return nil, fmt.Errorf("argument %d must be %s", i+1, t)
			}
		}
		vals, rest, err := values(rest[8:])
		if err != nil || len(vals) != 1 || !scalar(vals[0], result) {
			return nil, fmt.Errorf("expected one %s result", result)
		}
		cases = append(cases, Case{Args: args, Expected: vals[0]})
		rest = strings.TrimSpace(rest)
		if rest == "" {
			return cases, nil
		}
		if rest[0] != ',' {
			return nil, fmt.Errorf("expected comma between cases")
		}
		s = strings.TrimSpace(rest[1:])
	}
}

func splitParams(s string) []string {
	if strings.TrimSpace(s) == "" {
		return nil
	}
	return strings.Split(s, ",")
}

func parse(f *Function, body, after string, partial bool) error {
	fields := map[string]string{}
	var tests []string
	var lines []int
	inTests := false
	for offset, line := range strings.Split(body, "\n") {
		s := strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(line), "*"))
		if s == "" || s == "@nooa" {
			continue
		}
		if inTests && stepStart.MatchString(s) {
			tests = append(tests, s)
			lines = append(lines, f.Line+offset)
			continue
		}
		key, v, ok := strings.Cut(s, ":")
		if !ok {
			return fmt.Errorf("invalid field %q", s)
		}
		if _, exists := fields[key]; exists {
			return fmt.Errorf("duplicate %s", key)
		}
		v = strings.TrimSpace(v)
		fields[key] = v
		inTests = key == "Tests"
		switch key {
		case "Tests":
			if v != "" {
				tests = append(tests, v)
				lines = append(lines, f.Line+offset)
			}
		case "TLC", "TLA+/TLC":
			if v == "" {
				return fmt.Errorf("empty TLC rule")
			}
		case "Suite", "Component", "Fixture", "Policy", "Function", "Description", "Origin", "Alternatives", "Reason", "Source":
		default:
			return fmt.Errorf("unknown field %q", key)
		}
	}
	for _, key := range []string{"Description", "Origin", "Alternatives", "Reason"} {
		if fields[key] == "" {
			return fmt.Errorf("missing %s", key)
		}
	}
	f.Signature = fields["Function"]
	f.Description = fields["Description"]
	f.Origin = fields["Origin"]
	f.Alternatives = fields["Alternatives"]
	f.Reason = fields["Reason"]
	f.Source = fields["Source"]
	if !origin.MatchString(f.Origin) {
		return fmt.Errorf("Origin must be ai, human or library <import>")
	}
	if strings.HasPrefix(f.Origin, "library ") || f.Source != "" {
		u, err := url.Parse(f.Source)
		if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil {
			return fmt.Errorf("expected an HTTPS Source for the library")
		}
	}
	suite, specified := fields["Suite"]
	if _, ok := fields["Component"]; ok {
		if specified && suite != "e2e" {
			return fmt.Errorf("Component requires Suite: e2e")
		}
		f.Suite = "e2e"
		return parseComponent(f, fields, tests, lines, after, partial)
	}
	if !specified {
		suite = "unit"
	}
	if suite != "unit" && suite != "integration" {
		return fmt.Errorf("Function requires Suite: unit or integration")
	}
	f.Suite = suite
	if f.Signature == "" {
		return fmt.Errorf("missing Function or Component")
	}
	for _, key := range []string{"Fixture", "Policy"} {
		if _, ok := fields[key]; ok {
			return fmt.Errorf("%s requires Component", key)
		}
	}
	m := sig.FindStringSubmatch(f.Signature)
	if m == nil {
		return fmt.Errorf("invalid Function signature")
	}
	f.Name = m[1]
	var names, types []string
	for _, p := range splitParams(m[2]) {
		a := param.FindStringSubmatch(strings.TrimSpace(p))
		if a == nil {
			return fmt.Errorf("invalid parameter %q", p)
		}
		names = append(names, a[1])
		types = append(types, a[2])
	}
	if !partial || strings.TrimSpace(after) != "" {
		d := declaration.FindStringSubmatch(after)
		if d == nil || d[1]+d[2] != f.Name {
			return fmt.Errorf("expected named export %s immediately after annotation", f.Name)
		}
		actual := splitParams(d[3])
		if len(actual) != len(names) {
			return fmt.Errorf("parameter count differs from export")
		}
		for i, p := range actual {
			name, typ, typed := strings.Cut(p, ":")
			want := types[i]
			if want == "int" {
				want = "number"
			}
			if strings.TrimSpace(name) != names[i] || typed && strings.TrimSpace(typ) != want {
				return fmt.Errorf("parameter %d differs from export", i+1)
			}
		}
	}
	if len(tests) == 0 {
		return fmt.Errorf("missing Tests")
	}
	for _, s := range tests {
		cases, err := parseCases(s, types, m[3])
		if err != nil {
			return err
		}
		f.Cases = append(f.Cases, cases...)
	}
	v := fields["TLC"]
	if old := fields["TLA+/TLC"]; old != "" {
		if v != "" {
			return fmt.Errorf("duplicate TLC rule")
		}
		v = old
	}
	if v != "" && v != "none" {
		model, err := parseModel(v)
		if err != nil {
			return err
		}
		want := "int"
		if len(model.States) > 0 {
			want = "string"
		}
		if len(types) != 2 || types[0] != want || types[1] != want || m[3] != want {
			return fmt.Errorf("TLC %s requires (%s, %s): %s", model.Label(), want, want, want)
		}
		f.Model = model
	}
	return nil
}

func (r *Report) Scan(file, src string, start int, change string) {
	original := src
	var imports map[string]bool
	for {
		pos := strings.Index(src, "/**")
		if pos < 0 {
			return
		}
		start += strings.Count(src[:pos], "\n")
		// Skip empty comments without consuming the next block.
		if strings.HasPrefix(src[pos:], "/**/") {
			src = src[pos+4:]
			continue
		}
		src = src[pos+3:]
		end := strings.Index(src, "*/")
		if end < 0 {
			if marker.MatchString(src) {
				r.Problem(file, start, "incomplete @nooa block")
			}
			return
		}
		body := src[:end]
		src = src[end+2:]
		if marker.MatchString(body) {
			f := Function{File: file, Line: start, Change: change}
			if err := parse(&f, body, src, change != ""); err != nil {
				r.Problem(file, start, err.Error())
			} else {
				if lib, ok := strings.CutPrefix(f.Origin, "library "); ok {
					if imports == nil {
						imports = make(map[string]bool)
						for _, match := range directImport.FindAllStringSubmatch(original, -1) {
							imports[match[1]] = true
						}
					}
					found := imports[lib]
					f.ImportVisible = &found
				}
				r.Functions = append(r.Functions, f)
			}
		}
		start += strings.Count(body, "\n")
	}
}
