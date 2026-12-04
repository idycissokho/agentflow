# AgentFlow

Mini-plateforme **no-code** pour dessiner un agent IA sur un canevas, le configurer puis discuter avec lui,
en voyant chaque appel d'outil en direct et en **validant chaque écriture** avant qu'elle n'ait lieu.

Projet 01 — ISI · M2GL · Ingénierie Logicielle AI-Native 2 · 2026-2027.
Référence du projet (contrats, normes, plan) : [CLAUDE.md](CLAUDE.md) · Architecture : [docs/architecture.md](docs/architecture.md)
· Décisions : [docs/adr/](docs/adr/).

## Démarrage rapide (Docker)

```bash
cp .env.example .env          # renseigner la clé du fournisseur LLM (voir « Configuration »)
docker compose up --build
```

Ouvrir **http://localhost:8080**. L'API est aussi exposée sur http://localhost:8000 (documentation : `/docs`).
Le dossier `workspace/` du dépôt est monté dans le conteneur : c'est le seul dossier que les outils peuvent toucher.

## Installation locale (développement)

Prérequis : [uv](https://docs.astral.sh/uv/) (installe Python 3.11), Node.js LTS, GNU Make.

```bash
cp .env.example .env
make install      # uv sync + npm ci
make dev          # API sur :8000 et front sur http://localhost:5173 (proxy /api vers l'API)
```

## Configuration

Toutes les variables sont dans [`.env.example`](.env.example). **Les clés ne vont jamais dans le workflow JSON
ni dans le dépôt** : uniquement dans `.env` (ignoré par Git).

| Variable | Rôle |
|----------|------|
| `LLM_PROVIDER` | Fournisseur par défaut : `google`, `groq`, `openrouter` ou `ollama` |
| `LLM_MODEL` | Modèle utilisé quand le bloc Agent est sur « Automatique » (ex. `openai/gpt-oss-120b`) |
| `GOOGLE_API_KEY` | Clé Gemini (gratuite sur Google AI Studio) |
| `GROQ_API_KEY` | Clé GroqCloud (gratuite) |
| `OPENROUTER_API_KEY` | Clé OpenRouter (gratuite) : ajoute les modèles `:free` au choix du bloc Agent |
| `OLLAMA_BASE_URL` | Serveur Ollama local (aucune clé) |
| `WORKSPACE_DIR` | Dossier de travail des outils (par défaut `workspace/`) |

Le fournisseur d'un agent se choisit dans son bloc ; s'il est sur « Automatique », il est déduit du nom du modèle
(`gemini-*` → Google, `nom:tag` → Ollama), sinon `LLM_PROVIDER` s'applique.

## Utilisation

1. **Importer** `examples/wf-notes.json` (ou glisser les blocs de la palette : Entrée → Agent → Sortie,
   puis Tool01/Tool02 sur la poignée violette **tools** de l'agent).
2. Cliquer un bloc pour le configurer (modèle, prompt, dossier racine, droits, validation humaine).
   Dans le bloc **Tool01 · Excel**, le bouton **Téléverser un classeur (.xlsx)** ajoute un fichier de votre
   ordinateur au dossier de l'outil ; l'agent reçoit la liste des classeurs disponibles.
3. **Valider** : les erreurs s'affichent sur chaque bloc et dans une liste cliquable.
4. Onglet **Exécution** : écrire la demande. Les blocs s'allument, la trace montre chaque appel ;
   avant chaque écriture, une fenêtre demande d'**approuver ou refuser**.
5. Onglet **Historique** : revoir une exécution passée. **Exporter** télécharge le workflow en `.json`.

### Scénario de démonstration

> « Calcule la moyenne de chaque étudiant, ajoute une colonne Moyenne, crée resultats.xlsx avec le classement,
> puis range les anciens fichiers dans un dossier archives. »

- En ligne de commande : `make demo` (copie du classeur dans `demo-workspace/`, validations au clavier,
  vérification automatique de `resultats.xlsx`).
- Valeurs exactes : `make reference` (règles : 40 % CC + 60 % examen, `ABS` = 0, moyenne pondérée par les
  coefficients, arrondi à 2 décimales).
- Pour rejouer la démo dans l'interface, remettre `workspace/data/notes_M2GL.xlsx` en place après une exécution
  (`git checkout workspace/data/notes_M2GL.xlsx` et supprimer `workspace/archives/`, `workspace/data/resultats.xlsx`).

Variantes à tester avant la soutenance : retirer Tool02 (l'agent doit dire qu'il ne peut pas archiver),
décocher la validation humaine, interdire l'écriture, modifier le prompt.

## Commandes

| Commande | Effet |
|----------|-------|
| `make install` | Dépendances back (uv) et front (npm) |
| `make dev` | API (rechargement auto) + front Vite |
| `make lint` / `make format` | ruff + ESLint + Prettier |
| `make typecheck` | mypy `--strict` + `tsc` |
| `make test` | pytest (couverture) + Vitest |
| `make types` | Régénère `frontend/src/api/schema.d.ts` depuis l'OpenAPI |
| `make demo` / `make reference` | Démo en ligne de commande / classement de référence |

## Qualité

- Back : 388 tests (unitaires, intégration HTTP/SSE, bout en bout avec un modèle simulé, sans réseau),
  couverture 99 %, 100 % sur `tools/` et `compiler/`. mypy strict, ruff.
- Front : 66 tests Vitest + Testing Library (règles de connexion, stores, flux SSE simulé, formulaires,
  validation humaine). TypeScript strict, ESLint `strictTypeChecked`.
- CI GitHub Actions : lint, typage et tests des deux côtés à chaque push.

## Structure

```
backend/     API FastAPI, moteur LangGraph, outils, persistance (Alembic)
frontend/    React + React Flow + Zustand + TanStack Query
docs/        énoncé, architecture, ADR, plan du rapport
workspace/   dossier de travail des outils (bac à sable, monté en volume)
examples/    workflow de démonstration
scripts/     calcul de référence des moyennes
```

## Limites connues

Pas d'authentification ni de multi-utilisateur ; un seul processus serveur (RunManager en mémoire, SQLite) :
une validation en attente est perdue au redémarrage ; un seul agent par workflow ; les calculs du modèle ne sont
pas garantis (d'où le script de référence).
