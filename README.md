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

## Structure

```
backend/     API FastAPI, moteur d'agent (LangGraph), outils
docs/        énoncé, ADR, rapport
workspace/   dossier de travail des outils (bac à sable)
examples/    workflows de démonstration
```
