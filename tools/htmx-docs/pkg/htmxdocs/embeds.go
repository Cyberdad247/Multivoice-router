package htmxdocs

import (
	"embed"
	"io/fs"
	"sync"
)

//go:embed docs/*.md
var DocsFS embed.FS

//go:embed templates/*
var TemplatesFS embed.FS

//go:embed static/*
var StaticFS embed.FS

var (
	fsMu         sync.RWMutex
	activeDocsFS fs.FS = DocsFS
	activeTplFS  fs.FS = TemplatesFS
	activeStatFS fs.FS = StaticFS
	runtimeMode        = "embed.FS"
)

// SetActiveFS switches the runtime asset provider (e.g., os.DirFS("pkg/htmxdocs") on bare metal).
func SetActiveFS(root fs.FS) {
	fsMu.Lock()
	defer fsMu.Unlock()
	if root == nil {
		activeDocsFS = DocsFS
		activeTplFS = TemplatesFS
		activeStatFS = StaticFS
		runtimeMode = "embed.FS"
	} else {
		activeDocsFS = root
		activeTplFS = root
		activeStatFS = root
		runtimeMode = "os.DirFS"
	}
	ClearDocCache()
}

func getActiveDocsFS() fs.FS {
	fsMu.RLock()
	defer fsMu.RUnlock()
	return activeDocsFS
}

func getActiveTemplatesFS() fs.FS {
	fsMu.RLock()
	defer fsMu.RUnlock()
	return activeTplFS
}

func getActiveStaticFS() fs.FS {
	fsMu.RLock()
	defer fsMu.RUnlock()
	return activeStatFS
}

func getRuntimeMode() string {
	fsMu.RLock()
	defer fsMu.RUnlock()
	return runtimeMode
}
