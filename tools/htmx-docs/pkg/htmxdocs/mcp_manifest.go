package htmxdocs

import (
	"encoding/json"
	"net/http"
)

func mcpManifestHandler(w http.ResponseWriter, r *http.Request) {
	manifest := map[string]interface{}{
		"schema_version": "1.0",
		"name":           "camelot-htmx-docs",
		"endpoint":       "/api/mcp",
		"protocol":       "jsonrpc-2.0",
		"capabilities": map[string]interface{}{
			"description": "Camelot-OS Living Canonical Documents & Agent-Native WebMCP Surface",
			"tools": []map[string]interface{}{
				{
					"name":        "search_docs",
					"description": "Keyword search over canonical Camelot documentation",
					"parameters": map[string]interface{}{
						"type": "object",
						"properties": map[string]interface{}{
							"query": map[string]interface{}{"type": "string", "description": "Search query"},
						},
						"required": []string{"query"},
					},
				},
				{
					"name":        "get_doc",
					"description": "Retrieve full Markdown content and SHA-256 hash of a document slug",
					"parameters": map[string]interface{}{
						"type": "object",
						"properties": map[string]interface{}{
							"slug": map[string]interface{}{"type": "string", "description": "Document slug"},
						},
						"required": []string{"slug"},
					},
				},
				{
					"name":        "verify_doc_hash",
					"description": "Verify a document SHA-256 signature against the VCL ledger",
					"parameters": map[string]interface{}{
						"type": "object",
						"properties": map[string]interface{}{
							"slug": map[string]interface{}{"type": "string", "description": "Document slug"},
						},
						"required": []string{"slug"},
					},
				},
				{
					"name":        "search_cloudbrain",
					"description": "Unified SearchDispatcher query across canonical docs and live CloudBrain",
					"parameters": map[string]interface{}{
						"type": "object",
						"properties": map[string]interface{}{
							"query":  map[string]interface{}{"type": "string"},
							"scope":  map[string]interface{}{"type": "string", "enum": []string{"all", "canonical", "cloudbrain"}},
							"knight": map[string]interface{}{"type": "string"},
						},
						"required": []string{"query"},
					},
				},
				{
					"name":        "cloudbrain_status",
					"description": "Retrieve honest live vs degraded status for local index and CloudBrain backend",
					"parameters": map[string]interface{}{
						"type":       "object",
						"properties": map[string]interface{}{},
					},
				},
			},
		},
	}

	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "GET, OPTIONS")
	_ = json.NewEncoder(w).Encode(manifest)
}
