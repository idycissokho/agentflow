# AgentFlow — commandes de développement (voir CLAUDE.md §11)
SHELL := /bin/bash
export PATH := $(HOME)/.local/bin:$(PATH)

BACK := backend
FRONT := frontend
UV := cd $(BACK) && uv run
HAS_FRONT := $(wildcard $(FRONT)/package.json)

.PHONY: install dev dev-back dev-front lint format typecheck test demo reference clean

install: ## Installe les dépendances back (+ front si présent)
	cd $(BACK) && uv sync
ifneq ($(HAS_FRONT),)
	cd $(FRONT) && npm ci
endif

dev-back: ## Lance l'API avec rechargement automatique
	$(UV) uvicorn agentflow.main:create_app --factory --reload --port 8000

dev: ## Lance l'API (+ front si présent)
ifneq ($(HAS_FRONT),)
	$(MAKE) -j2 dev-back dev-front
else
	$(MAKE) dev-back
endif

dev-front:
	cd $(FRONT) && npm run dev

lint: ## Vérifie le style (ruff + eslint)
	$(UV) ruff check .
	$(UV) ruff format --check .
ifneq ($(HAS_FRONT),)
	cd $(FRONT) && npm run lint
endif

format: ## Formate le code
	$(UV) ruff check --fix .
	$(UV) ruff format .
ifneq ($(HAS_FRONT),)
	cd $(FRONT) && npm run format
endif

typecheck: ## Typage strict (mypy + tsc)
	$(UV) mypy
ifneq ($(HAS_FRONT),)
	cd $(FRONT) && npx tsc --noEmit
endif

test: ## Tests avec couverture (pytest + vitest)
	$(UV) pytest
ifneq ($(HAS_FRONT),)
	cd $(FRONT) && npm test -- --run
endif

demo: ## Scénario de démo avec le vrai LLM (.env), validations dans le terminal
	$(UV) python -m agentflow.demo

reference: ## Classement de référence calculé en Python
	$(UV) python ../scripts/reference_moyennes.py

clean: ## Supprime les caches
	rm -rf $(BACK)/.pytest_cache $(BACK)/.mypy_cache $(BACK)/.ruff_cache $(BACK)/.coverage
