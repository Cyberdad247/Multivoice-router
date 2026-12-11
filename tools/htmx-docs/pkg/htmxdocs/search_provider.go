package htmxdocs

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"time"
)

// Provider is the abstraction over search backends (BP-E).
type Provider interface {
	Name() string
	Available() bool
	Search(ctx context.Context, req Request) (Response, error)
}

type Request struct {
	Query    string
	Limit    int
	Scope    string
	Knight   string
	MinScore float64
	Timeout  time.Duration
}

type Response struct {
	Hits      []Hit
	Provider  string
	LatencyMs int64
	Degraded  bool
	Truncated bool
}

type Hit struct {
	ID          string  `json:"id"`
	DocPath     string  `json:"slug"`
	Title       string  `json:"title"`
	Section     string  `json:"source"`
	Knight      string  `json:"knight,omitempty"`
	Score       float64 `json:"confidence"`
	Excerpt     string  `json:"snippet,omitempty"`
	ContentHash string  `json:"content_hash,omitempty"`
	Provider    string  `json:"provider"`
}

var (
	ErrUnavailable   = errors.New("provider unavailable")
	ErrTimeout       = errors.New("provider timeout")
	ErrCloudBrain5xx = errors.New("cloudbrain 5xx")
	ErrHashMismatch  = errors.New("content hash mismatch")
)

// LocalProvider serves offline-first canonical search from the atomic inverted index.
type LocalProvider struct{}

func NewLocalProvider() *LocalProvider { return &LocalProvider{} }
func (p *LocalProvider) Name() string  { return "local" }
func (p *LocalProvider) Available() bool {
	return GetSearchState() != nil
}

func (p *LocalProvider) Search(ctx context.Context, req Request) (Response, error) {
	start := time.Now()
	if err := ctx.Err(); err != nil {
		return Response{}, ErrTimeout
	}
	if req.Scope == "cloudbrain" {
		return Response{Provider: "local", Hits: []Hit{}, LatencyMs: time.Since(start).Milliseconds()}, nil
	}

	state := GetSearchState()
	if state == nil {
		return Response{Provider: "local", Hits: []Hit{}}, nil
	}

	qLower := strings.ToLower(strings.TrimSpace(req.Query))
	matchedDocs := make(map[string]DocumentMeta)
	for token, docs := range state.InvertedIndex {
		if strings.Contains(token, qLower) {
			for slug, doc := range docs {
				matchedDocs[slug] = doc
			}
		}
	}

	hits := make([]Hit, 0, len(matchedDocs))
	for _, doc := range matchedDocs {
		hashPreview := doc.Hash
		if len(hashPreview) > 8 {
			hashPreview = hashPreview[:8]
		}
		hits = append(hits, Hit{
			ID:          doc.ID,
			DocPath:     doc.Slug,
			Title:       doc.Title,
			Section:     "canonical",
			Score:       1.0,
			Excerpt:     "Canonical documentation node (SHA-256 " + hashPreview + ")",
			ContentHash: doc.Hash,
			Provider:    "local",
		})
	}

	sort.Slice(hits, func(i, j int) bool { return hits[i].DocPath < hits[j].DocPath })
	truncated := false
	if req.Limit > 0 && len(hits) > req.Limit {
		hits = hits[:req.Limit]
		truncated = true
	}

	return Response{
		Hits:      hits,
		Provider:  "local",
		LatencyMs: time.Since(start).Milliseconds(),
		Truncated: truncated,
	}, nil
}

// validateCloudBrainEndpoint enforces http/https and blocks link-local/metadata/private ranges.
func validateCloudBrainEndpoint(raw string) (*url.URL, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil, ErrUnavailable
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Hostname() == "" {
		return nil, ErrUnavailable
	}
	host := strings.ToLower(parsed.Hostname())
	if host == "localhost" || strings.HasSuffix(host, ".local") {
		return nil, ErrUnavailable
	}
	if ip := net.ParseIP(host); ip != nil {
		if ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() {
			return nil, ErrUnavailable
		}
	}
	return parsed, nil
}

// CloudBrainProvider executes live bounded HTTP search against a configured CLOUDBRAIN_URL.
// Zero synthetic hardcoded stubs; gracefully reports ErrUnavailable when unconfigured.
type CloudBrainProvider struct {
	endpoint string
	client   *http.Client
}

func NewCloudBrainProvider(endpoint string) *CloudBrainProvider {
	validated := ""
	if u, err := validateCloudBrainEndpoint(endpoint); err == nil {
		validated = strings.TrimRight(u.String(), "/")
	}
	return &CloudBrainProvider{
		endpoint: validated,
		client: &http.Client{
			Timeout: 3500 * time.Millisecond,
			CheckRedirect: func(*http.Request, []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
	}
}

func (p *CloudBrainProvider) Name() string    { return "cloudbrain" }
func (p *CloudBrainProvider) Available() bool { return p.endpoint != "" }

func (p *CloudBrainProvider) Search(ctx context.Context, req Request) (Response, error) {
	start := time.Now()
	if !p.Available() {
		return Response{}, ErrUnavailable
	}
	if req.Scope == "canonical" {
		return Response{Provider: "cloudbrain", Hits: []Hit{}, LatencyMs: time.Since(start).Milliseconds()}, nil
	}

	payload, _ := json.Marshal(map[string]interface{}{
		"query":  req.Query,
		"limit":  req.Limit,
		"knight": req.Knight,
	})
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, p.endpoint+"/api/v1/search", bytes.NewReader(payload))
	if err != nil {
		return Response{}, ErrUnavailable
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Accept", "application/json")

	resp, err := p.client.Do(httpReq)
	if err != nil {
		return Response{}, ErrTimeout
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 500 {
		return Response{}, ErrCloudBrain5xx
	}
	if resp.StatusCode != http.StatusOK {
		return Response{}, ErrUnavailable
	}

	var decoded struct {
		Hits []Hit `json:"hits"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&decoded); err != nil {
		return Response{}, ErrUnavailable
	}

	state := GetSearchState()
	verified := make([]Hit, 0, len(decoded.Hits))
	for _, hit := range decoded.Hits {
		hit.Provider = "cloudbrain"
		if hit.Section == "" {
			hit.Section = "cloudbrain"
		}
		if state != nil {
			if localDoc, exists := state.DocBySlug[hit.DocPath]; exists && hit.ContentHash != "" && hit.ContentHash != localDoc.Hash {
				continue // Gate G2: reject mismatched hashes
			}
		}
		verified = append(verified, hit)
	}

	return Response{
		Hits:      verified,
		Provider:  "cloudbrain",
		LatencyMs: time.Since(start).Milliseconds(),
	}, nil
}

// SearchDispatcher fans out queries across LocalProvider and CloudBrainProvider with graceful degradation.
type SearchDispatcher struct {
	providers []Provider
}

func NewSearchDispatcher(providers ...Provider) *SearchDispatcher {
	return &SearchDispatcher{providers: providers}
}

func (d *SearchDispatcher) CloudBrainAvailable() bool {
	for _, p := range d.providers {
		if p.Name() == "cloudbrain" {
			return p.Available()
		}
	}
	return false
}

func (d *SearchDispatcher) Search(ctx context.Context, req Request) (Response, error) {
	start := time.Now()
	var merged []Hit
	seen := make(map[string]bool)
	degraded := false

	for _, p := range d.providers {
		if !p.Available() {
			if p.Name() == "cloudbrain" {
				degraded = true
			}
			continue
		}
		resp, err := p.Search(ctx, req)
		if err != nil {
			if p.Name() == "cloudbrain" {
				degraded = true
				continue
			}
			return Response{}, err
		}
		for _, hit := range resp.Hits {
			key := hit.Provider + ":" + hit.DocPath
			if !seen[key] {
				seen[key] = true
				merged = append(merged, hit)
			}
		}
	}

	sort.Slice(merged, func(i, j int) bool {
		if merged[i].Score == merged[j].Score {
			return merged[i].DocPath < merged[j].DocPath
		}
		return merged[i].Score > merged[j].Score
	})

	truncated := false
	if req.Limit > 0 && len(merged) > req.Limit {
		merged = merged[:req.Limit]
		truncated = true
	}

	return Response{
		Hits:      merged,
		Provider:  "dispatcher",
		LatencyMs: time.Since(start).Milliseconds(),
		Degraded:  degraded,
		Truncated: truncated,
	}, nil
}
