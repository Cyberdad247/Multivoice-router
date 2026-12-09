package htmxdocs

import (
	"io/fs"
	"log"
	"net/http"
	"os"
)

// NewApp creates the default Vercel Serverless handler backed by immutable embed.FS.
func NewApp() http.Handler {
	return NewAppWithFS(nil)
}

// NewAppWithFS creates the hardened HTTP multiplexer backed by custom fs.FS (e.g. os.DirFS on bare metal).
func NewAppWithFS(root fs.FS) http.Handler {
	SetActiveFS(root)
	if err := InitSearchIndex(); err != nil {
		log.Printf("Failed to initialize search index: %v", err)
	}

	dispatcher := NewSearchDispatcher(
		NewLocalProvider(),
		NewCloudBrainProvider(os.Getenv("CLOUDBRAIN_URL")),
	)
	limiter := NewTokenBucketLimiter(50, 100)

	mux := http.NewServeMux()
	mux.HandleFunc("/healthz", healthzHandler)
	mux.HandleFunc("/docs/", docsHandler)
	mux.Handle("/api/vcl", limiter.WrapFunc(vclHandler))
	mux.Handle("/api/search", limiter.WrapFunc(searchHandler))
	mux.Handle("/api/mcp", limiter.WrapFunc(makeMcpHandler(dispatcher)))
	mux.HandleFunc("/.well-known/mcp.json", mcpManifestHandler)
	mux.HandleFunc("/api/mcp/manifest", mcpManifestHandler)
	mux.Handle("/api/agent/dump", limiter.WrapFunc(agentDumpHandler))
	mux.Handle("/api/agent/doc/", limiter.WrapFunc(agentDocHandler))
	mux.Handle("/api/cloudbrain/search", limiter.WrapFunc(makeCloudBrainSearchHandler(dispatcher)))
	mux.Handle("/api/cloudbrain/status", limiter.WrapFunc(makeCloudBrainStatusHandler(dispatcher)))
	mux.Handle("/static/", http.FileServer(http.FS(getActiveStaticFS())))
	mux.HandleFunc("/", indexHandler)

	return withSecurityHeaders(mux)
}
