# AgentFlow

Mini-plateforme **no-code** pour dessiner un agent IA sur un canevas, le configurer puis discuter avec lui,
en voyant chaque appel d'outil en direct et en validant chaque écriture.

Projet 01 — ISI · M2GL · Ingénierie Logicielle AI-Native 2 · 2026-2027.
La référence du projet (architecture, contrats, plan de construction) est [CLAUDE.md](CLAUDE.md).

## Prérequis

- [uv](https://docs.astral.sh/uv/) (installe Python 3.11 automatiquement)
- GNU Make
- Node.js LTS (à partir de la Partie 2, pour le front)

## Installation

```bash
cp .env.example .env      # puis renseigner la clé du fournisseur LLM choisi
make install
```

## Commandes

| Commande | Effet |
|----------|-------|
| `make dev` | Lance l'API sur http://localhost:8000 (documentation : `/docs`) |
| `make lint` | Vérifie le style (ruff) |
| `make format` | Formate le code |
| `make typecheck` | Typage strict (mypy) |
| `make test` | Tests avec couverture (pytest) |
| `make demo` | Scénario de démonstration avec le vrai LLM, validations dans le terminal |
| `make reference` | Classement de référence calculé en Python (pour vérifier l'agent) |

## Démo de la Partie 1 (ligne de commande)

1. Créer `.env` à partir de `.env.example` et renseigner la clé du fournisseur choisi
   (`GOOGLE_API_KEY` pour Gemini, `GROQ_API_KEY` pour Groq ; Ollama n'en demande pas).
   Le modèle se règle dans `examples/wf-notes.json` (bloc `agent`).
2. Lancer `make demo`.
   - Le scénario s'exécute sur une **copie** du classeur dans `demo-workspace/`, recréée à chaque lancement :
     le fichier `workspace/data/notes_M2GL.xlsx` du dépôt n'est jamais modifié.
   - Chaque écriture est présentée avant exécution : répondre `o` pour approuver, `n` (ou un commentaire)
     pour refuser. `--yes` approuve tout : `cd backend && uv run python -m agentflow.demo --yes`.
   - À la fin, `resultats.xlsx` est comparé au calcul de référence (`make reference`).

## API

Documentation interactive : http://localhost:8000/docs (après `make dev`). Principales routes :
`/workflows` (CRUD, `ETag` / `If-Match`), `/workflows/{id}/validate`, `/workflows/{id}/runs`,
`/runs/{id}/events` (SSE, `Last-Event-ID`), `/runs/{id}/decision`, `/runs/{id}`.

## Structure

```
backend/     API FastAPI, moteur d'agent (LangGraph), outils
docs/        énoncé, ADR, rapport
workspace/   dossier de travail des outils (bac à sable)
examples/    workflows de démonstration
scripts/     calcul de référence des moyennes
```
