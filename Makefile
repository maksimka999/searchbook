SHELL := /bin/bash
.DEFAULT_GOAL := help

COMPOSE ?= docker compose
NX      ?= npx nx

-include .env
WEB_PORT       ?= 8080
SERVICE_A_PORT ?= 3001
SERVICE_B_PORT ?= 3002

A := http://localhost:$(SERVICE_A_PORT)
B := http://localhost:$(SERVICE_B_PORT)

.PHONY: help up down restart logs ps health urls build rebuild clean nuke \
        dev-a dev-b dev-web install lint test build-all verify fmt proto \
        seed seed-if-empty fetch import jobs search events report

## ---------------------------------------------------------------- help ------

help: ## Show this help
	@awk 'BEGIN { FS = ":.*## "; print "\nUsage: make <target>\n" } \
		/^## -+ .* -+$$/ { gsub(/^## -+ | -+$$/, ""); printf "\n\033[1m%s\033[0m\n", $$0 } \
		/^[a-zA-Z0-9_-]+:.*## / { printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)
	@echo

## ---------------------------------------------------------------- stack -----

up: ## Build and start the whole stack, seed it, wait until it is healthy
	$(COMPOSE) up -d --build --wait
	@$(MAKE) --no-print-directory seed-if-empty
	@$(MAKE) --no-print-directory urls

down: ## Stop the stack, keeping volumes
	$(COMPOSE) down

restart: ## Restart application containers without touching mongo/redis
	$(COMPOSE) restart service-a service-b report-svc web

logs: ## Follow logs (make logs s=service-a for one service)
	$(COMPOSE) logs -f --tail=100 $(s)

ps: ## Show container status
	$(COMPOSE) ps

health: ## Curl both services' health endpoints
	@curl -fsS $(A)/health | { command -v jq >/dev/null && jq . || cat; }
	@curl -fsS $(B)/health | { command -v jq >/dev/null && jq . || cat; }

urls: ## Print where everything is listening
	@echo
	@echo "  web         http://localhost:$(WEB_PORT)"
	@echo "  service-a   $(A)/docs"
	@echo "  service-b   $(B)/docs"
	@echo

## ---------------------------------------------------------------- data ------

q ?= tolkien
n ?= 20000
autoseed_n ?= 5000
dataset ?= fiction history science love war

seed-if-empty:
	@if curl -fsS "$(A)/api/search?q=the&limit=1" | grep -q '"items":\[\]'; then \
		echo "database is empty — ingesting $(autoseed_n) records to start with"; \
		echo "the download runs first and the import second, so give it a few minutes"; \
		echo "for the full dataset afterwards: make seed"; \
		$(MAKE) --no-print-directory seed n=$(autoseed_n); \
	fi

seed: ## Fetch a dataset AND import it into MongoDB (make seed dataset="dune tolkien")
	@queries=$$(printf '"%s",' $(dataset) | sed 's/,$$//'); \
	curl -fsS -X POST $(A)/api/ingest/fetch \
		-H 'content-type: application/json' \
		-d "{\"queries\":[$$queries],\"format\":\"ndjson\",\"targetCount\":$(n),\"autoImport\":true}" \
		| { command -v jq >/dev/null && jq . || cat; }
	@echo "poll: make jobs   (fetch first, then the chained import)"

fetch: ## Fetch a dataset to a file only, without importing it
	@queries=$$(printf '"%s",' $(dataset) | sed 's/,$$//'); \
	curl -fsS -X POST $(A)/api/ingest/fetch \
		-H 'content-type: application/json' \
		-d "{\"queries\":[$$queries],\"format\":\"$(format)\",\"targetCount\":$(n)}" \
		| { command -v jq >/dev/null && jq . || cat; }
	@echo "then: make import job=<jobId>"

format ?= ndjson

import: ## Import a fetched dataset into MongoDB (make import job=<fetch job id>)
	@curl -fsS -X POST $(A)/api/ingest/import/$(job) \
		| { command -v jq >/dev/null && jq . || cat; }

jobs: ## List ingest jobs, newest first
	@curl -fsS "$(A)/api/ingest/jobs?limit=5" | { command -v jq >/dev/null && jq . || cat; }

search: ## Query the search API (make search q=tolkien)
	@curl -fsS "$(A)/api/search?q=$(q)&limit=5" | { command -v jq >/dev/null && jq . || cat; }

events: ## Show the newest events service B recorded from service A
	@curl -fsS "$(B)/api/logs?limit=5" | { command -v jq >/dev/null && jq . || cat; }

report: ## Download the PDF telemetry report to ./report.pdf
	@curl -fsS -o report.pdf "$(B)/api/reports/pdf" && echo "wrote report.pdf"

## ---------------------------------------------------------------- develop ---

install: ## Install workspace dependencies
	npm ci

dev-a: ## Run service-a locally with reload
	$(NX) serve service-a

dev-b: ## Run service-b locally with reload
	$(NX) serve service-b

dev-web: ## Run the Angular dev server (proxies /api/a and /api/b)
	$(NX) serve web

## ---------------------------------------------------------------- verify ----

lint: ## Lint every project (Go included, via its own target)
	$(NX) run-many -t lint

test: ## Run every test suite (Go included)
	$(NX) run-many -t test

build-all: ## Build every project
	$(NX) run-many -t build

verify: ## Everything CI runs: format check, lint, test, build
	$(NX) format:check
	$(NX) run-many -t lint test build

fmt: ## Format the workspace
	$(NX) format:write

proto: ## Regenerate the Go gRPC stubs from proto/report.proto
	$(NX) run report-svc:proto

## ---------------------------------------------------------------- clean -----

build: build-all ## Alias for build-all

rebuild: ## Rebuild images from scratch, ignoring the layer cache
	$(COMPOSE) build --no-cache

clean: ## Remove build output and caches (keeps node_modules and volumes)
	rm -rf dist coverage .angular .nx/cache apps/report-svc/bin

nuke: ## Stop the stack and delete its volumes — destroys ingested data
	$(COMPOSE) down -v --remove-orphans
