package contract

import (
	"fmt"
	"regexp"
	"strings"
)

type Step struct {
	Op   string `json:"op"`
	Args []any  `json:"args"`
}

type Coverage struct {
	Covered int   `json:"covered"`
	Total   int   `json:"total"`
	Missed  []int `json:"missed"`
}

var stepStart = regexp.MustCompile(`^[a-zA-Z]+\(`)
var componentName = regexp.MustCompile(`^[A-Z][a-zA-Z0-9_]*$`)
var sibling = regexp.MustCompile(`^\./[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*\.ts$`)

// Argument types are checked during static review too. Never evaluate a
// comment as JavaScript or allow its text to select arbitrary page methods.
var stepTypes = map[string]string{
	"render": "", "mobile": "", "reload": "", "click": "s", "submit": "s", "repeat": "i",
	"advance": "i", "mock": "si", "offline": "s", "hold": "s", "release": "",
	"expectVisible": "s", "expectValidation": "s", "expectType": "ss", "expectDisabled": "s",
	"expectEnabled": "s", "expectAccessible": "", "expectSnapshot": "ss", "expectCookie": "s",
	"expectNoOverflow": "", "expectCalls": "si", "expectStatus": "si",
}

func scenario(s string, line int) (Case, error) {
	c := Case{Line: line}
	var labels []string
	held := false
	for {
		head := stepStart.FindString(s)
		if head == "" || len(c.Steps) >= 32 {
			return c, fmt.Errorf("expected a step (maximum 32)")
		}
		op := strings.TrimSuffix(head, "(")
		types, ok := stepTypes[op]
		if !ok {
			return c, fmt.Errorf("unknown step %s", op)
		}
		args, rest, err := values(s[len(head):])
		if err != nil || len(args) != len(types) {
			return c, fmt.Errorf("invalid arguments for %s", op)
		}
		for i, t := range types {
			if t == 's' && (!scalar(args[i], "string") || args[i] == "") || t == 'i' && !scalar(args[i], "int") {
				return c, fmt.Errorf("invalid argument %d for %s", i+1, op)
			}
		}
		n := len(c.Steps)
		switch op {
		case "repeat":
			if n == 0 || c.Steps[n-1].Op != "submit" || args[0].(float64) < 2 || args[0].(float64) > 10 || held {
				return c, fmt.Errorf("repeat requires submit and count 2..10")
			}
		case "advance":
			if args[0].(float64) < 1 || args[0].(float64) > 86400000 {
				return c, fmt.Errorf("advance requires 1..86400000 ms")
			}
		case "render":
			if n != 0 {
				return c, fmt.Errorf("render must be first")
			}
		case "hold":
			if held {
				return c, fmt.Errorf("nested hold")
			}
			held = true
		case "release":
			if !held {
				return c, fmt.Errorf("release without hold")
			}
			held = false
		case "mock", "expectStatus":
			if args[1].(float64) < 200 || args[1].(float64) > 599 {
				return c, fmt.Errorf("invalid HTTP status")
			}
		case "expectCalls":
			if args[1].(float64) < 0 {
				return c, fmt.Errorf("negative call count")
			}
		}
		c.Steps = append(c.Steps, Step{op, args})
		labels = append(labels, s[:len(s)-len(rest)])
		if rest == "" {
			break
		}
		if rest[0] != '.' {
			return c, fmt.Errorf("expected . between steps")
		}
		s = rest[1:]
	}
	last := len(labels) - 1
	if last == 0 || !strings.HasPrefix(c.Steps[last].Op, "expect") || held {
		return c, fmt.Errorf("scenario requires an action, a final expectation and no pending hold")
	}
	c.Args = []any{strings.Join(labels[:last], ".")}
	c.Expected = labels[last]
	return c, nil
}

func parseComponent(f *Function, fields map[string]string, tests []string, lines []int, after string, partial bool) error {
	for _, key := range []string{"Function", "TLC", "TLA+/TLC"} {
		if _, ok := fields[key]; ok {
			return fmt.Errorf("Component cannot declare %s, use Policy for TLC", key)
		}
	}
	f.Component = true
	f.Name = fields["Component"]
	f.Signature = "<" + f.Name + " />"
	f.Fixture = fields["Fixture"]
	f.Policy = fields["Policy"]
	if !componentName.MatchString(f.Name) {
		return fmt.Errorf("invalid Component name")
	}
	for _, key := range []string{"Fixture", "Policy"} {
		if path, ok := fields[key]; ok && !sibling.MatchString(path) {
			return fmt.Errorf("%s must reference a sibling ./file.ts", key)
		}
	}
	if !partial || strings.TrimSpace(after) != "" {
		d := declaration.FindStringSubmatch(after)
		if d == nil || d[1]+d[2] != f.Name || strings.TrimSpace(d[3]) != "" {
			return fmt.Errorf("expected named export %s() immediately after annotation", f.Name)
		}
	}
	if len(tests) == 0 {
		return fmt.Errorf("missing Tests")
	}
	for i, t := range tests {
		c, err := scenario(t, lines[i])
		if err != nil {
			return fmt.Errorf("scenario L%d: %w", lines[i], err)
		}
		for _, step := range c.Steps {
			if step.Op == "submit" && f.Fixture == "" {
				return fmt.Errorf("submit requires Fixture")
			}
		}
		f.Cases = append(f.Cases, c)
	}
	return nil
}
