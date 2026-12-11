package handler

import (
	"net/http"

	htmxdocs "htmx-docs/pkg/htmxdocs"
)

// Vercel Go Serverless entrypoint uses immutable compile-time embed.FS.
var app = htmxdocs.NewApp()

func Handler(w http.ResponseWriter, r *http.Request) {
	app.ServeHTTP(w, r)
}
