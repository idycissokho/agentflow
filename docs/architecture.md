# Architecture d'AgentFlow

AgentFlow transforme un **dessin** (un workflow JSON produit par le canevas) en un **agent exécutable**
(un graphe LangGraph). Le canevas décrit la *composition* de l'agent — modèle, outils, droits — et non l'ordre des
appels : c'est le LLM qui décide, à l'exécution, quels outils appeler et dans quel ordre (boucle ReAct).

## Vue d'ensemble

```
Front React ──JSON (REST)──▶ API FastAPI ──▶ Compilateur ──▶ Graphe LangGraph ──▶ Tool01 Excel / Tool02 Fichiers
     ▲                           │                                                    │
     └──── événements (SSE) ─────┤                                                    ▼
                                 ▼                                          workspace/ (bac à sable)
                          SQLite (workflows, runs, événements, journal)
```

## Back-end (`backend/src/agentflow`)

| Couche | Rôle | Dépend de |
|--------|------|-----------|
| `domain/` | Modèle du workflow (union discriminée Pydantic), validation sémantique, événements | Pydantic uniquement |
| `tools/` | Bac à sable, fabriques d'outils Excel et fichiers, registre | `domain` |
| `llm/` | Fabrique de modèles (Gemini, Groq, Ollama) et modèle simulé pour les tests | `domain`, `core` |
| `compiler/` | JSON → `StateGraph` : `call_model` → `human_review` → `tools`, traducteur d'événements | `domain`, `tools`, `llm` |
| `persistence/` | ORM SQLAlchemy, dépôts, migrations Alembic | `domain` |
| `services/` | Cas d'usage : CRUD des workflows, `RunManager` (exécution, diffusion, reprise) | tout ce qui précède |
| `api/` | Routes HTTP, DTO, dépendances FastAPI | `services` |

Les dépendances vont vers l'intérieur : `domain` n'importe ni FastAPI, ni SQLAlchemy, ni LangChain.

### Cycle d'une exécution

1. `POST /workflows/{id}/runs` : le workflow est validé puis compilé ; un run `pending` est créé.
2. Le `RunManager` lance `graph.astream(..., stream_mode=["updates", "custom"])` dans une tâche `asyncio`.
3. Chaque morceau du flux est traduit en événements (`node_start`, `tool_call`, `interrupt`…), **persistés puis émis**.
4. Sur une écriture soumise à validation, `human_review` appelle `interrupt()` : le run passe en `awaiting_decision`.
5. `POST /runs/{id}/decision` reprend le graphe avec `Command(resume=…)` ; les refus deviennent des `ToolMessage`.
6. Quand le modèle répond sans appel d'outil, un événement `message` puis `end` clôt le run.

### Sécurité des outils

- Chaque outil est lié à un `Sandbox` : `WORKSPACE_DIR / root du bloc`. **Le modèle ne choisit jamais la racine.**
- Tout chemin est résolu (`Path.resolve`, liens symboliques compris) puis vérifié sous la racine ; chemins absolus,
  lecteurs Windows, `..`, encodages `%2e%2e`, octet nul : refusés.
- Liste blanche d'extensions, 20 Ko de texte et 500 lignes au plus renvoyés au modèle, écritures atomiques.
- Les fonctions d'écriture ne sont exposées que si le bloc l'autorise ; `fs_supprimer` est désactivé par défaut.
- Toute erreur devient un message en français pour le modèle : l'agent ne plante jamais sur une erreur d'outil.

## Front-end (`frontend/src`)

| Dossier | Contenu |
|---------|---------|
| `api/` | Types générés depuis l'OpenAPI (`make types`), client `fetch` typé (Problem Details), hooks TanStack Query |
| `lib/` | Catalogue des blocs, règles de connexion, conversion canevas ⇄ JSON |
| `store/` | Zustand : canevas, problèmes de validation, exécution en cours (réducteur d'événements SSE) |
| `features/canvas/` | Canevas React Flow, nœuds personnalisés, palette, formulaires (react-hook-form + zod) |
| `features/run/` | Discussion, trace, fenêtre de validation, abonnement SSE |
| `features/workflows/` | Barre d'outils (nouveau, ouvrir, enregistrer, valider, importer, exporter), historique |

État serveur = TanStack Query ; état local = Zustand ; aucun `fetch` dans les composants ; aucune logique d'IA côté front.

## Décisions

Voir [`docs/adr/`](adr/).
