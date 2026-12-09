package htmxdocs

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"html"
	"io/fs"
	"net/http"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync/atomic"

	"github.com/yuin/goldmark"
	meta "github.com/yuin/goldmark-meta"
	"github.com/yuin/goldmark/parser"
)

type DocumentMeta struct {
	ID    string   `json:"id"`
	Title string   `json:"title"`
	Slug  string   `json:"slug"`
	Tags  []string `json:"tags"`
	Hash  string   `json:"hash"`
}

type SearchState struct {
	SearchIndex   []DocumentMeta
	InvertedIndex map[string]map[string]DocumentMeta
	DocBySlug     map[string]DocumentMeta
	AggregateHash string
}

var (
	SearchIndex   []DocumentMeta
	InvertedIndex map[string]map[string]DocumentMeta
	searchState   atomic.Pointer[SearchState]
	tokenPattern  = regexp.MustCompile(`[a-z0-9]+`)
)

func GetSearchState() *SearchState {
	s := searchState.Load()
	if s == nil {
		_ = InitSearchIndex()
		s = searchState.Load()
	}
	return s
}

func tokenize(text string) []string {
	return tokenPattern.FindAllString(strings.ToLower(text), -1)
}

// InitSearchIndex parses all markdown files from the active fs.FS into a lock-free snapshot.
func InitSearchIndex() error {
	activeFS := getActiveDocsFS()
	files, err := fs.Glob(activeFS, "docs/*.md")
	if err != nil {
		return err
	}
	sort.Strings(files)

	newSearchIndex := make([]DocumentMeta, 0, len(files))
	newInvertedIndex := make(map[string]map[string]DocumentMeta)
	newDocBySlug := make(map[string]DocumentMeta)
	markdown := goldmark.New(goldmark.WithExtensions(meta.Meta))
	aggregateHasher := sha256.New()

	for _, file := range files {
		content, err := fs.ReadFile(activeFS, filepath.ToSlash(file))
		if err != nil {
			continue
		}
		hashBytes := sha256.Sum256(content)
		hashStr := hex.EncodeToString(hashBytes[:])
		aggregateHasher.Write(hashBytes[:])

		var buf bytes.Buffer
		ctx := parser.NewContext()
		if err := markdown.Convert(content, &buf, parser.WithContext(ctx)); err != nil {
			continue
		}
		metaData := meta.Get(ctx)
		if metaData == nil || metaData["id"] == nil || metaData["title"] == nil {
			continue
		}

		slug := strings.TrimSuffix(filepath.Base(file), ".md")
		var tags []string
		if rawTags, ok := metaData["tags"].([]interface{}); ok {
			for _, t := range rawTags {
				tags = append(tags, fmt.Sprint(t))
			}
		}

		docMeta := DocumentMeta{
			ID:    fmt.Sprint(metaData["id"]),
			Title: fmt.Sprint(metaData["title"]),
			Slug:  slug,
			Tags:  tags,
			Hash:  hashStr,
		}
		newSearchIndex = append(newSearchIndex, docMeta)
		newDocBySlug[slug] = docMeta

		tokenSet := make(map[string]struct{})
		for _, tok := range tokenize(docMeta.Title + " " + docMeta.ID + " " + docMeta.Slug + " " + strings.Join(docMeta.Tags, " ")) {
			tokenSet[tok] = struct{}{}
		}
		for tok := range tokenSet {
			if newInvertedIndex[tok] == nil {
				newInvertedIndex[tok] = make(map[string]DocumentMeta)
			}
			newInvertedIndex[tok][slug] = docMeta
		}
	}

	nextState := &SearchState{
		SearchIndex:   newSearchIndex,
		InvertedIndex: newInvertedIndex,
		DocBySlug:     newDocBySlug,
		AggregateHash: hex.EncodeToString(aggregateHasher.Sum(nil)),
	}
	SearchIndex = newSearchIndex
	InvertedIndex = newInvertedIndex
	searchState.Store(nextState)
	return nil
}

func searchHandler(w http.ResponseWriter, r *http.Request) {
	query := strings.ToLower(strings.TrimSpace(r.FormValue("q")))
	state := GetSearchState()
	if state == nil {
		http.Error(w, "search index uninitialized", http.StatusInternalServerError)
		return
	}

	matchedDocs := make(map[string]DocumentMeta)
	if query != "" {
		for token, docs := range state.InvertedIndex {
			if strings.Contains(token, query) {
				for slug, doc := range docs {
					matchedDocs[slug] = doc
				}
			}
		}
	}

	if strings.Contains(r.Header.Get("Accept"), "application/json") {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(matchedDocs)
		return
	}

	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	if len(matchedDocs) == 0 {
		w.Write([]byte("<li style='color: var(--text-secondary);'>No matching documents found.</li>"))
		return
	}

	results := make([]string, 0, len(matchedDocs))
	for _, doc := range matchedDocs {
		results = append(results, fmt.Sprintf(
			`<li><a href="/docs/%s" hx-get="/docs/%s" hx-target="#content" hx-push-url="true">%s <span style="font-size: 0.7em; color: var(--text-secondary);">[%s]</span></a></li>`,
			html.EscapeString(doc.Slug),
			html.EscapeString(doc.Slug),
			html.EscapeString(doc.Title),
			html.EscapeString(doc.ID),
		))
	}
	sort.Strings(results)
	w.Write([]byte(strings.Join(results, "\n")))
}

func vclHandler(w http.ResponseWriter, r *http.Request) {
	state := GetSearchState()
	if state == nil {
		http.Error(w, `{"error":"index uninitialized"}`, http.StatusInternalServerError)
		return
	}

	if state.AggregateHash != "" {
		etag := fmt.Sprintf(`"%s"`, state.AggregateHash)
		if match := r.Header.Get("If-None-Match"); match == etag || match == state.AggregateHash {
			w.WriteHeader(http.StatusNotModified)
			return
		}
		w.Header().Set("ETag", etag)
		w.Header().Set("Cache-Control", "public, max-age=60, stale-while-revalidate=600")
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"status":         "VCL Active",
		"runtime_fs":     getRuntimeMode(),
		"aggregate_hash": state.AggregateHash,
		"count":          len(state.SearchIndex),
		"index":          state.SearchIndex,
	})
}
