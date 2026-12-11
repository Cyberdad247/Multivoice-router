package htmxdocs

import (
	"bytes"
	"fmt"
	"html"
	"io/fs"
	"regexp"
	"strings"
	"sync"

	"github.com/yuin/goldmark"
	meta "github.com/yuin/goldmark-meta"
	"github.com/yuin/goldmark/parser"
)

// In-Memory AST HTML fragment cache (N111)
var docCache sync.Map

var validSlugPattern = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$`)

// ClearDocCache evicts all cached HTML fragments (called on FS switch or reload).
func ClearDocCache() {
	docCache.Range(func(key, _ any) bool {
		docCache.Delete(key)
		return true
	})
}

// InvalidateDocSlug evicts a single document slug from the cache.
func InvalidateDocSlug(slug string) {
	docCache.Delete(slug)
}

// SanitizeSlug validates document slugs against traversal or unexpected path segments.
func SanitizeSlug(raw string) (string, error) {
	slug := strings.TrimSpace(strings.TrimSuffix(raw, ".md"))
	if slug == "" {
		return "getting-started", nil
	}
	if !validSlugPattern.MatchString(slug) {
		return "", fmt.Errorf("invalid document slug")
	}
	return slug, nil
}

// LoadAndRenderDoc fulfills N011/N012 with strict front-matter validation and HTML escaping (BP-D).
func LoadAndRenderDoc(rawSlug string) (string, string, error) {
	safeSlug, err := SanitizeSlug(rawSlug)
	if err != nil {
		return "", "", err
	}

	if cached, ok := docCache.Load(safeSlug); ok {
		entry := cached.([2]string)
		return entry[0], entry[1], nil
	}

	filePath := "docs/" + safeSlug + ".md"
	content, err := fs.ReadFile(getActiveDocsFS(), filePath)
	if err != nil {
		return "", "", fmt.Errorf("document not found: %s", safeSlug)
	}

	markdown := goldmark.New(
		goldmark.WithExtensions(meta.Meta),
	)

	var buf bytes.Buffer
	ctx := parser.NewContext()
	if err := markdown.Convert(content, &buf, parser.WithContext(ctx)); err != nil {
		return "", "", fmt.Errorf("markdown parsing failed: %w", err)
	}

	metaData := meta.Get(ctx)
	if metaData == nil {
		return "", "", fmt.Errorf("N002 contract violation: missing YAML front matter")
	}
	if metaData["id"] == nil || metaData["title"] == nil {
		return "", "", fmt.Errorf("N002 contract violation: 'id' and 'title' are required in front matter")
	}

	safeID := html.EscapeString(fmt.Sprint(metaData["id"]))
	safeTitle := html.EscapeString(fmt.Sprint(metaData["title"]))
	safeDate := ""
	if metaData["date"] != nil {
		safeDate = html.EscapeString(fmt.Sprint(metaData["date"]))
	}

	htmlOutput := fmt.Sprintf(
		`<div class="doc-fragment fade-in"><div class="doc-meta" style="margin-bottom: 1.5rem; padding-bottom: 1rem; border-bottom: 1px solid var(--border);"><span class="badge" style="margin-right: 0.5rem;">%s</span><span class="date" style="color: var(--text-secondary); font-size: 0.9rem;">%s</span></div><div class="doc-body">%s</div></div>`,
		safeID,
		safeDate,
		buf.String(),
	)

	docCache.Store(safeSlug, [2]string{htmlOutput, safeTitle})
	return htmlOutput, safeTitle, nil
}
