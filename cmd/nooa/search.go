package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

// Only an explicit search sends the supplied terms to the public registry.
// No local paths, source code or npm configuration are collected.
type candidate struct {
	Name        string            `json:"name"`
	Version     string            `json:"version"`
	Description string            `json:"description"`
	Date        string            `json:"date"`
	License     string            `json:"license"`
	Links       map[string]string `json:"links"`
}

func candidates(query string) ([]candidate, error) {
	if query == "" {
		return nil, fmt.Errorf("supply public npm search terms")
	}
	client := http.Client{Timeout: 10 * time.Second}
	res, err := client.Get("https://registry.npmjs.org/-/v1/search?size=10&text=" + url.QueryEscape(query))
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("npm: %s", res.Status)
	}
	var data struct{ Objects []struct{ Package candidate } }
	if err := json.NewDecoder(io.LimitReader(res.Body, 2<<20)).Decode(&data); err != nil {
		return nil, err
	}
	items := make([]candidate, 0, len(data.Objects))
	for _, entry := range data.Objects {
		items = append(items, entry.Package)
	}
	return items, nil
}

func search(args []string, machine bool) int {
	query := strings.TrimSpace(strings.Join(args, " "))
	items, err := candidates(query)
	if machine {
		report := map[string]any{"command": "search", "query": query, "ok": err == nil, "candidates": items}
		if err != nil {
			report["error"] = err.Error()
		}
		if err := json.NewEncoder(os.Stdout).Encode(report); err != nil {
			return 2
		}
	} else if err != nil {
		fmt.Fprintln(os.Stderr, err)
	} else {
		for _, p := range items {
			fmt.Printf("%q · %q · %q\n  %q\n", p.Name+"@"+p.Version, p.License, p.Description, p.Links["npm"])
		}
	}
	if err != nil {
		return 1
	}
	return 0
}
