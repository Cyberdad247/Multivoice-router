package htmxdocs

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

func TestDeepLinkSSRNegotiation(t *testing.T) {
	app := NewApp()

	// VER-SSR-01: Direct request returns full HTML shell + Vary: HX-Request
	req := httptest.NewRequest(http.MethodGet, "/docs/architecture", nil)
	rec := httptest.NewRecorder()
	app.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	if rec.Header().Get("Vary") != "HX-Request" {
		t.Fatalf("expected Vary: HX-Request, got %q", rec.Header().Get("Vary"))
	}
	body := rec.Body.String()
	if !strings.Contains(body, "<!DOCTYPE html>") || !strings.Contains(body, "doc-fragment") {
		t.Fatalf("expected full SSR HTML shell containing doc-fragment")
	}

	// VER-SSR-02: HTMX request returns fragment only
	hxReq := httptest.NewRequest(http.MethodGet, "/docs/architecture", nil)
	hxReq.Header.Set("HX-Request", "true")
	hxRec := httptest.NewRecorder()
	app.ServeHTTP(hxRec, hxReq)

	hxBody := hxRec.Body.String()
	if strings.Contains(hxBody, "<!DOCTYPE html>") || !strings.Contains(hxBody, "doc-fragment") {
		t.Fatalf("expected fragment-only HTML on HX-Request: true")
	}
}

func TestWave0RouteAndAirGap(t *testing.T) {
	app := NewApp()

	// VER-NAV-01: /docs/wave-0 resolves with HTTP 200
	req := httptest.NewRequest(http.MethodGet, "/docs/wave-0", nil)
	rec := httptest.NewRecorder()
	app.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "DOC-WAVE-0") {
		t.Fatalf("expected /docs/wave-0 HTTP 200 with DOC-WAVE-0 badge, got %d", rec.Code)
	}

	// VER-AIR-01: Zero external CDN references in shell
	rootReq := httptest.NewRequest(http.MethodGet, "/", nil)
	rootRec := httptest.NewRecorder()
	app.ServeHTTP(rootRec, rootReq)
	rootHTML := rootRec.Body.String()
	if strings.Contains(rootHTML, "unpkg.com") || strings.Contains(rootHTML, "fonts.googleapis.com") {
		t.Fatalf("found disallowed external CDN reference in index.html")
	}
	if !strings.Contains(rootHTML, "/static/vendor/htmx.min.js") {
		t.Fatalf("expected vendored /static/vendor/htmx.min.js script tag")
	}
}

func TestXssEscapingAndRateLimiting(t *testing.T) {
	app := NewApp()

	// SEC-XSS-01: Payload must be escaped
	form := url.Values{"cmd": {`<img src=x onerror=alert(1)>`}}
	req := httptest.NewRequest(http.MethodPost, "/api/mcp", strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	rec := httptest.NewRecorder()
	app.ServeHTTP(rec, req)

	body := rec.Body.String()
	if strings.Contains(body, "<img") || !strings.Contains(body, "&lt;img") {
		t.Fatalf("XSS payload was not HTML-escaped: %s", body)
	}
	if rec.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("missing X-Content-Type-Options: nosniff")
	}

	// SEC-RL-01: Burst over 100 triggers HTTP 429
	got429 := false
	for i := 0; i < 120; i++ {
		r := httptest.NewRequest(http.MethodGet, "/api/search?q=htmx", nil)
		r.RemoteAddr = "198.51.100.42:12345"
		w := httptest.NewRecorder()
		app.ServeHTTP(w, r)
		if w.Code == http.StatusTooManyRequests {
			got429 = true
			break
		}
	}
	if !got429 {
		t.Fatalf("expected HTTP 429 Too Many Requests after burst")
	}
}

func TestCloudBrainDegradedAndWebMcpRpc(t *testing.T) {
	t.Setenv("CLOUDBRAIN_URL", "")
	app := NewApp()

	// VER-CB-01: Honest degraded local status, zero synthetic CB-ARCH-404 stubs
	stReq := httptest.NewRequest(http.MethodGet, "/api/cloudbrain/status", nil)
	stRec := httptest.NewRecorder()
	app.ServeHTTP(stRec, stReq)
	if !strings.Contains(stRec.Body.String(), "DEGRADED_LOCAL_ONLY") {
		t.Fatalf("expected DEGRADED_LOCAL_ONLY status, got %s", stRec.Body.String())
	}

	// VER-MCP-01: JSON-RPC 2.0 tools/call for verify_doc_hash
	rpcPayload, _ := json.Marshal(map[string]interface{}{
		"jsonrpc": "2.0",
		"id":      1,
		"method":  "tools/call",
		"params": map[string]interface{}{
			"name":      "verify_doc_hash",
			"arguments": map[string]interface{}{"slug": "wave-0"},
		},
	})
	mcpReq := httptest.NewRequest(http.MethodPost, "/api/mcp", bytes.NewReader(rpcPayload))
	mcpReq.Header.Set("Content-Type", "application/json")
	mcpRec := httptest.NewRecorder()
	app.ServeHTTP(mcpRec, mcpReq)
	if !strings.Contains(mcpRec.Body.String(), `"verified":true`) {
		t.Fatalf("expected JSON-RPC verified:true response, got %s", mcpRec.Body.String())
	}
}
