package main

import (
	"fmt"
	"log"
	"net/http"
	"os"
	"time"

	htmxdocs "htmx-docs/pkg/htmxdocs"
)

func main() {
	// BP-B: Use live os.DirFS on bare metal so fsnotify hot-reloads modified Markdown files.
	liveFS := os.DirFS("pkg/htmxdocs")
	app := htmxdocs.NewAppWithFS(liveFS)
	htmxdocs.StartFileWatcher("pkg/htmxdocs/docs")

	port := os.Getenv("PORT")
	if port == "" {
		port = "8484"
	}

	srv := &http.Server{
		Addr:              ":" + port,
		Handler:           app,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	fmt.Printf("[N013] Bare-Metal HTMX Docs Core listening on :%s (DirFS hot-reload active)\n", port)
	log.Fatal(srv.ListenAndServe())
}
