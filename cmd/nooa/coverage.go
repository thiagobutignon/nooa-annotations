package main

import "fmt"

type metric struct {
	Covered int      `json:"covered"`
	Total   int      `json:"total"`
	Percent *float64 `json:"percent"`
}

func (m metric) String() string {
	if m.Percent == nil {
		return "—"
	}
	return fmt.Sprintf("%.2f%% (%d/%d)", *m.Percent, m.Covered, m.Total)
}

type metrics struct {
	Lines      metric `json:"lines"`
	Functions  metric `json:"functions"`
	Branches   metric `json:"branches"`
	Statements metric `json:"statements"`
}

type coverageReport struct {
	metrics
	Files []struct {
		metrics
		File   string `json:"file"`
		Missed []int  `json:"missed"`
	} `json:"files"`
}

func (c coverageReport) print() {
	fmt.Printf("Coverage · lines %s · functions %s · branches %s · statements %s\n", c.Lines, c.Functions, c.Branches, c.Statements)
	for _, f := range c.Files {
		fmt.Printf("  %s · lines %s · missed %v\n", f.File, f.Lines, f.Missed)
	}
}
