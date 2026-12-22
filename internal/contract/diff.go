package contract

import (
	"regexp"
	"strconv"
	"strings"
)

func IsSource(path string) bool {
	return strings.HasSuffix(path, ".tsx") || (strings.HasSuffix(path, ".ts") && !strings.HasSuffix(path, ".d.ts"))
}

var hunk = regexp.MustCompile(`^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@`)

// Review keeps old and new sides separate. Never stitch noncontiguous hunks.
func Review(diff string) Report {
	r := Report{Functions: []Function{}, Issues: []Issue{}}
	var old, new strings.Builder
	var before, after string
	var left, right int
	flush := func() {
		if left == 0 && right == 0 {
			return
		}
		if IsSource(before) {
			r.Scan(before, old.String(), left, "before")
		}
		if IsSource(after) {
			r.Scan(after, new.String(), right, "after")
		}
		old.Reset()
		new.Reset()
		left, right = 0, 0
	}
	for _, line := range strings.Split(strings.ReplaceAll(diff, "\r\n", "\n"), "\n") {
		if strings.HasPrefix(line, "diff --git ") {
			flush()
			before = ""
			after = ""
			continue
		}
		if m := hunk.FindStringSubmatch(line); m != nil {
			flush()
			left, _ = strconv.Atoi(m[1])
			right, _ = strconv.Atoi(m[2])
			continue
		}
		if left == 0 && right == 0 {
			if strings.HasPrefix(line, "--- ") {
				before = strings.TrimPrefix(line[4:], "a/")
			}
			if strings.HasPrefix(line, "+++ ") {
				after = strings.TrimPrefix(line[4:], "b/")
			}
			continue
		}
		if len(line) == 0 {
			continue
		}
		if line[0] == ' ' || line[0] == '-' {
			old.WriteString(line[1:])
			old.WriteByte('\n')
		}
		if line[0] == ' ' || line[0] == '+' {
			new.WriteString(line[1:])
			new.WriteByte('\n')
		}
	}
	flush()
	return r
}
