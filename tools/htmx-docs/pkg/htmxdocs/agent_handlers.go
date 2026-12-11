package htmxdocs

import (
	"encoding/json"
	"fmt"
	"io/fs"
	"net/http"
	"strings"
)

func agentDumpHandler(w http.ResponseWriter, r *http.Request) {
	state := GetSearchState()
	if state == nil {
		http.Error(w, "Search state uninitialized", http.StatusInternalServerError)
		return
	}

	if state.AggregateHash != "" {
		etag := fmt.Sprintf(`"%s"`, state.AggregateHash)
		if match := r.Header.Get("If-None-Match"); match == etag || match == state.AggregateHash {
			w.WriteHeader(http.StatusNotModified)
			return
		}
		w.Header().Set("ETag", etag)
	}

	w.Header().Set("Content-Type", "text/markdown; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=300, stale-while-revalidate=1200")
	flusher, canFlush := w.(http.Flusher)

	w.Write([]byte("# CAMELOT WORLD_TREE: AGENT-NATIVE CONTEXT DUMP\n\n"))
	if canFlush {
		flusher.Flush()
	}

	activeFS := getActiveDocsFS()
	for _, meta := range state.SearchIndex {
		w.Write([]byte(fmt.Sprintf("## %s [%s]\n", meta.Title, meta.ID)))
		content, err := fs.ReadFile(activeFS, "docs/"+meta.Slug+".md")
		if err == nil {
			w.Write(content)
		}
		w.Write([]byte("\n\n---\n\n"))
		if canFlush {
			flusher.Flush()
		}
	}
}

func agentDocHandler(w http.ResponseWriter, r *http.Request) {
	rawSlug := strings.TrimPrefix(r.URL.Path, "/api/agent/doc/")
	safeSlug, err := SanitizeSlug(rawSlug)
	if err != nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		w.Write([]byte(`{"error":"invalid document slug"}`))
		return
	}

	state := GetSearchState()
	var docHash string
	if state != nil {
		if meta, ok := state.DocBySlug[safeSlug]; ok {
			docHash = meta.Hash
		}
	}

	if docHash != "" {
		etag := fmt.Sprintf(`"%s"`, docHash)
		if match := r.Header.Get("If-None-Match"); match == etag || match == docHash {
			w.WriteHeader(http.StatusNotModified)
			return
		}
		w.Header().Set("ETag", etag)
		w.Header().Set("Cache-Control", "public, max-age=3600, stale-while-revalidate=86400")
	}

	content, err := fs.ReadFile(getActiveDocsFS(), "docs/"+safeSlug+".md")
	if err != nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusNotFound)
		w.Write([]byte(`{"error":"Agent Document Request Failed: Target Node Not Found"}`))
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"node":    safeSlug,
		"hash":    docHash,
		"status":  "assimilated",
		"content": string(content),
	})
}
