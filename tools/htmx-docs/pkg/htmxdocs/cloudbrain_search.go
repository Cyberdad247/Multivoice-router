package htmxdocs

import (
	"context"
	"encoding/json"
	"fmt"
	"html"
	"net/http"
	"strings"
	"time"
)

type UnifiedSearchResponse struct {
	Query     string `json:"query"`
	Scope     string `json:"scope"`
	TotalHits int    `json:"total_hits"`
	Degraded  bool   `json:"degraded"`
	LatencyMs int64  `json:"latency_ms"`
	Results   []Hit  `json:"results"`
}

// makeCloudBrainSearchHandler wires SearchDispatcher directly into /api/cloudbrain/search (BP-E).
func makeCloudBrainSearchHandler(dispatcher *SearchDispatcher) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		query := strings.TrimSpace(r.FormValue("q"))
		scope := strings.ToLower(strings.TrimSpace(r.FormValue("scope")))
		if scope == "" {
			scope = "all"
		}
		knight := strings.ToUpper(strings.TrimSpace(r.FormValue("knight")))

		if query == "" {
			if strings.Contains(r.Header.Get("Accept"), "application/json") {
				w.Header().Set("Content-Type", "application/json")
				_ = json.NewEncoder(w).Encode(UnifiedSearchResponse{
					Query:    "",
					Scope:    scope,
					Degraded: !dispatcher.CloudBrainAvailable(),
					Results:  []Hit{},
				})
				return
			}
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), 4*time.Second)
		defer cancel()

		resp, err := dispatcher.Search(ctx, Request{
			Query:  query,
			Scope:  scope,
			Knight: knight,
			Limit:  25,
		})
		if err != nil {
			http.Error(w, "search execution failed", http.StatusInternalServerError)
			return
		}

		if strings.Contains(r.Header.Get("Accept"), "application/json") {
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(UnifiedSearchResponse{
				Query:     query,
				Scope:     scope,
				TotalHits: len(resp.Hits),
				Degraded:  resp.Degraded,
				LatencyMs: resp.LatencyMs,
				Results:   resp.Hits,
			})
			return
		}

		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		if len(resp.Hits) == 0 {
			w.Write([]byte("<li style='color: var(--text-secondary); padding: 0.5rem;'>No matches found in active index.</li>"))
			return
		}

		var sb strings.Builder
		for _, item := range resp.Hits {
			if item.Section == "canonical" {
				sb.WriteString(fmt.Sprintf(
					`<li><a href="/docs/%s" hx-get="/docs/%s" hx-target="#content" hx-push-url="true"><span class="badge" style="font-size:0.65rem; padding: 0.1rem 0.3rem; margin-right: 0.3rem;">CANONICAL</span>%s <span style="font-size: 0.7em; color: var(--text-secondary);">[%s]</span></a></li>`,
					html.EscapeString(item.DocPath),
					html.EscapeString(item.DocPath),
					html.EscapeString(item.Title),
					html.EscapeString(item.ID),
				))
			} else {
				sb.WriteString(fmt.Sprintf(
					`<li style="padding: 0.35rem 0.5rem; margin-top: 0.3rem; border: 1px solid var(--border); border-radius: 4px;"><div style="font-weight: 500; color: #d8b4fe;">%s</div><div style="font-size: 0.75rem; color: var(--text-secondary); margin-top: 0.15rem;">%s (Score: %.2f)</div></li>`,
					html.EscapeString(item.Title),
					html.EscapeString(item.Excerpt),
					item.Score,
				))
			}
		}
		w.Write([]byte(sb.String()))
	}
}

// makeCloudBrainStatusHandler reports honest live vs degraded status (VER-CB-01).
func makeCloudBrainStatusHandler(dispatcher *SearchDispatcher) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		cbOnline := dispatcher.CloudBrainAvailable()
		state := GetSearchState()
		docCount := 0
		if state != nil {
			docCount = len(state.SearchIndex)
		}

		status := "ONLINE"
		mode := "Profile A (Local + CloudBrain)"
		if !cbOnline {
			status = "DEGRADED_LOCAL_ONLY"
			mode = "Profile C (Offline Local Index Only)"
		}

		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"status":               status,
			"degraded":             !cbOnline,
			"cloudbrain_connected": cbOnline,
			"local_index_docs":     docCount,
			"runtime_fs":           getRuntimeMode(),
			"degradation_mode":     mode,
		})
	}
}
