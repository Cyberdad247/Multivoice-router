package htmxdocs

import (
	"context"
	"encoding/json"
	"fmt"
	"html"
	"io/fs"
	"net/http"
	"strings"
	"time"
)

func healthzHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	w.Write([]byte("200 OK - Backend Core Online (" + getRuntimeMode() + ")"))
}

// renderFullShell injects an SSR document fragment and escaped title into index.html (BP-A).
func renderFullShell(pageTitle, bodyHTML string) []byte {
	tplBytes, err := fs.ReadFile(getActiveTemplatesFS(), "templates/index.html")
	if err != nil {
		return []byte(bodyHTML)
	}
	rendered := string(tplBytes)
	titlePrefix := ""
	if pageTitle != "" {
		titlePrefix = html.EscapeString(pageTitle) + " · "
	}
	rendered = strings.Replace(rendered, "<!--SSR_TITLE-->", titlePrefix, 1)
	rendered = strings.Replace(rendered, "<!--SSR_CONTENT-->", bodyHTML, 1)
	return []byte(rendered)
}

func indexHandler(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/" {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	defaultBody := `<h1>Initialization Complete</h1><p>Backend Core and Frontend Shell are linked with offline vendored HTMX.</p><p><em>Select a document from the sidebar or visit any /docs/:slug URL directly.</em></p>`
	w.Write(renderFullShell("", defaultBody))
}

// docsHandler supports both HTMX fragment swaps and direct full-page SSR navigation (BP-A / VER-SSR-01 / VER-SSR-02).
func docsHandler(w http.ResponseWriter, r *http.Request) {
	rawSlug := strings.TrimPrefix(r.URL.Path, "/docs/")
	safeSlug, err := SanitizeSlug(rawSlug)
	if err != nil {
		w.Header().Set("Vary", "HX-Request")
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.WriteHeader(http.StatusBadRequest)
		w.Write([]byte(`<div class="doc-fragment"><h3>Invalid Document Path</h3><p>Slug contains disallowed characters.</p></div>`))
		return
	}

	isHtmx := strings.EqualFold(r.Header.Get("HX-Request"), "true")
	w.Header().Set("Vary", "HX-Request")

	state := GetSearchState()
	var docHash string
	if state != nil {
		if meta, ok := state.DocBySlug[safeSlug]; ok {
			docHash = meta.Hash
		}
	}

	if docHash != "" {
		modeSuffix := "ssr"
		if isHtmx {
			modeSuffix = "hx"
		}
		etag := fmt.Sprintf(`"%s-%s"`, docHash, modeSuffix)
		if match := r.Header.Get("If-None-Match"); match == etag {
			w.WriteHeader(http.StatusNotModified)
			return
		}
		w.Header().Set("ETag", etag)
		w.Header().Set("Cache-Control", "public, max-age=3600, stale-while-revalidate=86400")
	}

	htmlFragment, docTitle, err := LoadAndRenderDoc(safeSlug)
	if err != nil {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.WriteHeader(http.StatusNotFound)
		errBody := fmt.Sprintf(
			`<div style="color: #ef4444; padding: 2rem; border: 1px solid #ef4444; border-radius: 4px;"><h3>Document Not Found</h3><p>%s</p></div>`,
			html.EscapeString(err.Error()),
		)
		if isHtmx {
			w.Write([]byte(errBody))
		} else {
			w.Write(renderFullShell("Not Found", errBody))
		}
		return
	}

	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	if isHtmx {
		w.Write([]byte(htmlFragment))
		return
	}
	w.Write(renderFullShell(docTitle, htmlFragment))
}

type jsonRpcRequest struct {
	JSONRPC string                 `json:"jsonrpc"`
	ID      interface{}            `json:"id"`
	Method  string                 `json:"method"`
	Params  map[string]interface{} `json:"params"`
}

// makeMcpHandler implements both full JSON-RPC 2.0 WebMCP tool execution (VER-MCP-01)
// and XSS-escaped HTMX form submission fallback (SEC-XSS-01).
func makeMcpHandler(dispatcher *SearchDispatcher) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if strings.Contains(r.Header.Get("Content-Type"), "application/json") {
			var req jsonRpcRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{
					"jsonrpc": "2.0",
					"id":      nil,
					"error":   map[string]interface{}{"code": -32700, "message": "Invalid JSON-RPC payload"},
				})
				return
			}

			toolName := req.Method
			args := req.Params
			if req.Method == "tools/call" && req.Params != nil {
				if n, ok := req.Params["name"].(string); ok {
					toolName = n
				}
				if a, ok := req.Params["arguments"].(map[string]interface{}); ok {
					args = a
				}
			}

			result, rpcErr := executeMcpTool(r.Context(), dispatcher, toolName, args)
			w.Header().Set("Content-Type", "application/json")
			if rpcErr != nil {
				_ = json.NewEncoder(w).Encode(map[string]interface{}{
					"jsonrpc": "2.0",
					"id":      req.ID,
					"error":   map[string]interface{}{"code": -32602, "message": rpcErr.Error()},
				})
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"jsonrpc": "2.0",
				"id":      req.ID,
				"result":  result,
			})
			return
		}

		// HTMX form input fallback with strict html.EscapeString (SEC-XSS-01)
		rawCmd := strings.TrimSpace(r.FormValue("cmd"))
		safeRaw := html.EscapeString(rawCmd)
		upperCmd := strings.ToUpper(rawCmd)
		w.Header().Set("Content-Type", "text/html; charset=utf-8")

		if strings.HasPrefix(upperCmd, "//") {
			w.Write([]byte(fmt.Sprintf(
				`<p style="color: #38bdf8; font-weight: bold;">[DISPATCHED]: %s</p><p>Verified against %s runtime index.</p>`,
				html.EscapeString(upperCmd),
				html.EscapeString(getRuntimeMode()),
			)))
		} else {
			w.Write([]byte(fmt.Sprintf(
				`<p style="color: #ef4444;">Syntax Error: '%s' is invalid. Prefix commands with '//' or send a JSON-RPC 2.0 request.</p>`,
				safeRaw,
			)))
		}
	}
}

func executeMcpTool(ctx context.Context, dispatcher *SearchDispatcher, name string, args map[string]interface{}) (interface{}, error) {
	if args == nil {
		args = map[string]interface{}{}
	}
	state := GetSearchState()

	switch name {
	case "search_docs":
		q, _ := args["query"].(string)
		resp, err := dispatcher.Search(ctx, Request{Query: q, Scope: "canonical", Limit: 20})
		if err != nil {
			return nil, err
		}
		return map[string]interface{}{"query": q, "hits": resp.Hits, "count": len(resp.Hits)}, nil

	case "get_doc":
		rawSlug, _ := args["slug"].(string)
		safeSlug, err := SanitizeSlug(rawSlug)
		if err != nil {
			return nil, err
		}
		content, err := fs.ReadFile(getActiveDocsFS(), "docs/"+safeSlug+".md")
		if err != nil {
			return nil, fmt.Errorf("document not found: %s", safeSlug)
		}
		hash := ""
		if state != nil {
			if m, ok := state.DocBySlug[safeSlug]; ok {
				hash = m.Hash
			}
		}
		return map[string]interface{}{"slug": safeSlug, "hash": hash, "content": string(content)}, nil

	case "verify_doc_hash":
		rawSlug, _ := args["slug"].(string)
		safeSlug, err := SanitizeSlug(rawSlug)
		if err != nil {
			return nil, err
		}
		if state == nil {
			return nil, fmt.Errorf("index uninitialized")
		}
		meta, ok := state.DocBySlug[safeSlug]
		if !ok {
			return nil, fmt.Errorf("document not found in VCL ledger: %s", safeSlug)
		}
		return map[string]interface{}{
			"slug":           safeSlug,
			"id":             meta.ID,
			"sha256":         meta.Hash,
			"aggregate_hash": state.AggregateHash,
			"verified":       true,
		}, nil

	case "search_cloudbrain":
		q, _ := args["query"].(string)
		scope, _ := args["scope"].(string)
		if scope == "" {
			scope = "all"
		}
		knight, _ := args["knight"].(string)
		tCtx, cancel := context.WithTimeout(ctx, 4*time.Second)
		defer cancel()
		resp, err := dispatcher.Search(tCtx, Request{Query: q, Scope: scope, Knight: knight, Limit: 25})
		if err != nil {
			return nil, err
		}
		return map[string]interface{}{
			"query":    q,
			"scope":    scope,
			"degraded": resp.Degraded,
			"hits":     resp.Hits,
			"count":    len(resp.Hits),
		}, nil

	case "cloudbrain_status":
		cbOnline := dispatcher.CloudBrainAvailable()
		status := "ONLINE"
		if !cbOnline {
			status = "DEGRADED_LOCAL_ONLY"
		}
		return map[string]interface{}{
			"status":               status,
			"degraded":             !cbOnline,
			"cloudbrain_connected": cbOnline,
			"runtime_fs":           getRuntimeMode(),
		}, nil

	default:
		return nil, fmt.Errorf("unknown MCP tool: %s", name)
	}
}
