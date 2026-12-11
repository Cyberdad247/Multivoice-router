package htmxdocs

import (
	"log"
	"path/filepath"
	"strings"

	"github.com/fsnotify/fsnotify"
)

// StartFileWatcher monitors the bare-metal docs directory and hot-reloads the AST cache & search index (BP-B).
func StartFileWatcher(docsDir string) {
	if strings.TrimSpace(docsDir) == "" {
		docsDir = filepath.Join("pkg", "htmxdocs", "docs")
	}

	watcher, err := fsnotify.NewWatcher()
	if err != nil {
		log.Printf("[N111 Watcher] Failed to initialize fsnotify: %v", err)
		return
	}

	go func() {
		defer watcher.Close()
		for {
			select {
			case event, ok := <-watcher.Events:
				if !ok {
					return
				}
				if event.Has(fsnotify.Write) || event.Has(fsnotify.Create) || event.Has(fsnotify.Remove) || event.Has(fsnotify.Rename) {
					if strings.HasSuffix(event.Name, ".md") {
						slug := strings.TrimSuffix(filepath.Base(event.Name), ".md")
						InvalidateDocSlug(slug)
						if err := InitSearchIndex(); err != nil {
							log.Printf("[N111 Watcher] Index rebuild failed: %v", err)
						} else {
							log.Printf("[N111 Watcher] Hot-reloaded document: %s", slug)
						}
					}
				}
			case err, ok := <-watcher.Errors:
				if !ok {
					return
				}
				log.Printf("[N111 Watcher] Error: %v", err)
			}
		}
	}()

	if err := watcher.Add(docsDir); err != nil {
		log.Printf("[N111 Watcher] Failed to watch %s: %v", docsDir, err)
	} else {
		log.Printf("[N111 Watcher] Active hot-reload watching %s", docsDir)
	}
}
