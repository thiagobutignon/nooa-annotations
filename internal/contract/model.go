package contract

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

// Independent oracles. Never derive the expected result from the code being tested.
var rules = map[string]string{
	"sum":        "a + b",
	"distance":   "IF a >= b THEN a - b ELSE b - a",
	"difference": "a - b",
	"product":    "a * b",
	"min":        "IF a <= b THEN a ELSE b",
	"max":        "IF a >= b THEN a ELSE b",
}

var modelSpec = regexp.MustCompile(`^([a-zA-Z0-9_./-]+)(?:\s+\[(-?\d+)\.\.(-?\d+)\])?$`)

func parseModel(v string) (*Model, error) {
	parts := modelSpec.FindStringSubmatch(v)
	if parts == nil {
		return nil, fmt.Errorf("expected TLC rule with optional [min..max]")
	}
	m := &Model{Min: -3, Max: 3}
	if _, ok := rules[parts[1]]; ok {
		m.Rule = parts[1]
	} else if strings.HasSuffix(parts[1], ".tla") {
		m.Path = parts[1]
	} else {
		return nil, fmt.Errorf("unknown TLC rule %q (sum, distance, difference, product, min, max or a .tla file)", parts[1])
	}
	if parts[2] != "" {
		lo, e1 := strconv.Atoi(parts[2])
		hi, e2 := strconv.Atoi(parts[3])
		if e1 != nil || e2 != nil || lo < -10000 || hi > 10000 || hi < lo || hi-lo >= 64 {
			return nil, fmt.Errorf("invalid domain (up to 64 integers within ±10000)")
		}
		m.Min, m.Max = lo, hi
	}
	return m, nil
}

func (m Model) Label() string {
	if m.Rule != "" {
		return m.Rule
	}
	return m.Path
}

func (m Model) Expected() string { return rules[m.Rule] }
