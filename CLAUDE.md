# CLAUDE.md — AgentFlow

> Fichier de référence du projet **AgentFlow** (ISI · M2GL · Ingénierie Logicielle AI-Native 2 · 2026-2027 · Projet 01).
> Claude Code lit ce fichier automatiquement à chaque session. Il contient : la vision produit, l'architecture,
> les contrats (JSON, API, événements), les normes de code, les règles de sécurité, la stratégie de tests et le plan
> de construction pas à pas. **Toute décision qui s'en écarte doit être justifiée dans un ADR (`docs/adr/`).**

---

## 0. Comment utiliser ce fichier avec Claude Code

1. Créer un dossier vide `agentflow/`, y copier ce fichier (`CLAUDE.md`), `Projet_M2GL_AgentFlow.pdf` (dans `docs/`)
   et `notes_M2GL.xlsx` (dans `workspace/data/`).
2. Lancer `claude` à la racine.
3. Exécuter les phases de la **section 13** dans l'ordre, une par une, en collant le prompt de chaque phase.
   Ne passer à la phase suivante que lorsque la *Definition of Done* de la phase est entièrement cochée.
4. Une phase = une branche Git = une Pull Request relue par un autre membre du groupe.

### Règles de conduite pour Claude Code (à respecter strictement)

- **Lire avant d'écrire** : avant toute modification, relire la section concernée de ce fichier et le code existant.
- **Le contrat est la loi** : le format JSON du workflow (§5), l'API (§6) et les événements SSE (§7) ne changent
  jamais d'un seul côté. Toute modification touche le back, le front, les tests et ce fichier dans la même PR.
- **Tests d'abord pour les outils et le compilateur** : écrire les tests (y compris les attaques de bac à sable)
  avant ou en même temps que le code.
- **Ne jamais déclarer une tâche terminée** sans avoir exécuté et fait passer : `make lint`, `make typecheck`, `make test`.
- **Aucun secret dans le code** : clés API uniquement via variables d'environnement (`.env`, jamais commité).
- **Petits commits atomiques** au format Conventional Commits (§11).
- **En cas d'ambiguïté avec l'énoncé**, s'arrêter et poser la question plutôt que d'inventer.
- **Pas de dépendance nouvelle** sans justification (une ligne dans la PR) ; préférer la bibliothèque standard.
- Le code, les identifiants et les commentaires techniques sont **en anglais** ; les textes affichés à l'utilisateur,
  les messages d'erreur des outils destinés au modèle et la documentation sont **en français**.
  Exception : les noms des fonctions-outils exposées au modèle restent ceux de l'énoncé (`excel_lire_plage`, …).

---

## 1. Vision produit

AgentFlow est une mini-plateforme **no-code** (dans l'esprit de n8n ou Langflow) qui permet de **dessiner un agent IA**
sur un canevas par glisser-déposer, de le configurer, puis de **discuter avec lui** en voyant en direct chaque
appel d'outil, avec **validation humaine avant toute écriture**.

**Différence essentielle avec n8n** : dans n8n, le canevas décrit une *séquence déterministe* d'étapes. Dans AgentFlow,
le canevas décrit la **composition d'un agent** (quel modèle, quels outils, quels droits). **L'ordre des appels d'outils
n'est pas dessiné : il est décidé à l'exécution par le LLM** (boucle ReAct). Le canevas est une *configuration*,
le compilateur la transforme en *graphe LangGraph exécutable*.

Deux niveaux pédagogiques : (1) construire la plateforme qui fabrique des agents ; (2) l'utiliser pour fabriquer
l'agent réel du scénario de démonstration (§12).

### Parcours utilisateur (exigences fonctionnelles)

| ID | Exigence |
|----|----------|
| F1 | Créer un workflow ; glisser les blocs de la palette sur le canevas. |
| F2 | Relier Entrée → Agent → Sortie ; brancher Tool01/Tool02 sur la poignée `tools` de l'Agent. Connexions invalides refusées. |
| F3 | Cliquer un bloc ouvre son panneau de configuration latéral. |
| F4 | Bouton « Valider » : erreurs signalées **par bloc** (agent sans modèle, outil non relié, dossier inexistant…). |
| F5 | Sauvegarder : le workflow est enregistré en JSON côté serveur ; le recharger à l'identique. |
| F6 | Panneau de chat : lancer l'agent ; chaque bloc s'allume pendant son exécution ; la trace montre appels, arguments, résultats. |
| F7 | Avant une écriture, l'agent se met en pause ; l'utilisateur **approuve ou refuse** dans l'interface. |
| F8 | Historique des exécutions ; export et import d'un workflow (fichier `.json`). |

### Exigences non fonctionnelles

| ID | Exigence |
|----|----------|
| NF1 | Sécurité des outils : bac à sable, liste blanche, limites, validation humaine (§9). |
| NF2 | Robustesse : une erreur d'outil ne fait jamais planter l'agent ; elle devient un message lisible par le modèle. |
| NF3 | Traçabilité : chaque appel d'outil est journalisé (workflow, run, fonction, arguments, durée, résultat). |
| NF4 | Testabilité : toute la chaîne est testable **sans réseau** grâce à un modèle simulé. |
| NF5 | Reproductibilité : installation en une commande (`make install` ou `docker compose up`). |
| NF6 | Qualité : lint, typage strict, couverture ≥ 80 % sur `tools/` et `compiler/`. |

---

## 2. Pile technique

| Couche | Choix | Rôle |
|--------|-------|------|
| Front | React + TypeScript (strict) + Vite | Application web |
| Canevas | `@xyflow/react` (React Flow v12) | Nœuds, poignées, glisser-déposer |
| État client | Zustand | État du canevas et de l'exécution en cours |
| État serveur | TanStack Query | Appels REST, cache, invalidation |
| Formulaires | react-hook-form + zod | Panneau de configuration |
| Style | Tailwind CSS | Mise en forme |
| Types partagés | `openapi-typescript` | Types TS **générés** depuis l'OpenAPI de FastAPI (source unique de vérité) |
| Back | Python 3.11, FastAPI, Pydantic v2, pydantic-settings | API REST + SSE |
| IA | LangChain (outils, modèles), LangGraph (StateGraph, ToolNode, interrupt, checkpointer SQLite) | Moteur d'agent |
| Excel | openpyxl | Tool01 |
| Persistance | SQLAlchemy 2 + SQLite (+ Alembic) | Workflows, runs, événements, journal d'outils |
| LLM | Gemini (clé gratuite), GroqCloud, OpenRouter (modèles `:free`) ou Ollama (local) | Choix par variable d'environnement ; catalogue des modèles gratuits (ADR 0006) |
| Qualité back | uv, ruff (lint + format), mypy `--strict`, pytest, pytest-asyncio, pytest-cov | |
| Qualité front | ESLint, Prettier, Vitest, Testing Library | |
| Livraison | Docker Compose, GitHub Actions (bonus), pre-commit | |

Versions : dernières versions **stables** au moment de l'installation, **verrouillées** (`uv.lock`, `package-lock.json`).
Node.js LTS.

---

## 3. Architecture

```
┌──────────────┐  JSON workflow (REST)   ┌──────────────┐        ┌──────────────┐       ┌───────────────┐
│  Front React │ ──────────────────────▶ │  API FastAPI │ ─────▶ │  Compilateur │ ────▶ │ Graphe        │
│  React Flow  │ ◀────────────────────── │              │        │ JSON → Graph │       │ LangGraph     │
└──────────────┘   événements (SSE)      └──────────────┘        └──────────────┘       └──────┬────────┘
                                                │                                             │ appels
                                                ▼                                             ▼
                                         ┌──────────────┐                          ┌──────────────────────┐
                                         │ SQLite       │                          │ Tool01 Excel         │
                                         │ workflows,   │                          │ Tool02 Fichiers      │
                                         │ runs, events │                          │ (bac à sable)        │
                                         └──────────────┘                          └──────────┬───────────┘
                                                                                              ▼
                                                                                    workspace/ (volume)
```

### Principes d'architecture

- **Architecture en couches** côté back : `api` (HTTP) → `services` (cas d'usage) → `domain` (modèles, règles)
  et `compiler` / `tools` / `llm` / `persistence` (infrastructure). Les dépendances vont **vers l'intérieur** :
  `domain` n'importe ni FastAPI, ni SQLAlchemy, ni LangChain.
- **Le front ne contient aucune logique IA** : il dessine, configure, envoie un JSON et affiche des événements.
- **Fabriques d'outils** : chaque outil est une fabrique `config -> list[BaseTool]` liée à un bac à sable.
  **Le modèle ne choisit jamais le dossier racine.**
- **Registre extensible** (pattern *Registry*) : ajouter un type de bloc = ajouter un modèle Pydantic + une fabrique
  + un composant de nœud, sans toucher au compilateur.
- **Injection de dépendances** FastAPI (`Depends`) pour la session DB, la configuration, la fabrique de LLM
  (remplaçable par le modèle simulé dans les tests).
- **Configuration 12-factor** : tout ce qui varie selon l'environnement passe par des variables d'environnement.

---

## 4. Arborescence du dépôt

```
agentflow/
├── CLAUDE.md
├── README.md                      # installation, lancement, démo
├── Makefile                       # install, dev, lint, typecheck, test, format, e2e
├── docker-compose.yml
├── .env.example                   # toutes les variables, sans valeur secrète
├── .gitignore  .editorconfig  .pre-commit-config.yaml
├── .github/
│   ├── workflows/ci.yml           # lint + typecheck + tests back & front
│   └── pull_request_template.md
├── docs/
│   ├── Projet_M2GL_AgentFlow.pdf
│   ├── adr/0001-sse-plutot-que-websocket.md …
│   ├── architecture.md
│   └── rapport/                   # rapport 5–8 pages
├── workspace/                     # dossier de travail monté en volume (bac à sable)
│   └── data/notes_M2GL.xlsx
├── examples/
│   └── wf-notes.json              # scénario de démonstration, rejouable
├── backend/
│   ├── pyproject.toml             # deps + config ruff, mypy, pytest, coverage
│   ├── Dockerfile
│   ├── alembic/ …
│   ├── src/agentflow/
│   │   ├── main.py                # create_app() : factory FastAPI, CORS, routers, handlers d'erreurs
│   │   ├── core/
│   │   │   ├── config.py          # Settings (pydantic-settings)
│   │   │   ├── logging.py         # logs structurés JSON, masquage des secrets
│   │   │   └── errors.py          # exceptions métier + mapping Problem Details (RFC 9457)
│   │   ├── domain/
│   │   │   ├── workflow.py        # Workflow, Node (union discriminée), Edge, configs par bloc
│   │   │   ├── validation.py      # validate_workflow() -> list[ValidationIssue]
│   │   │   └── events.py          # RunEvent et ses types
│   │   ├── tools/
│   │   │   ├── sandbox.py         # Sandbox : resolve(), check_extension(), limites
│   │   │   ├── excel.py           # fabrique_excel(ExcelConfig) -> list[BaseTool]
│   │   │   ├── filesystem.py      # fabrique_fs(FsConfig) -> list[BaseTool]
│   │   │   ├── registry.py        # FABRIQUES = {"excel_tool": ..., "fs_tool": ...}
│   │   │   └── audit.py           # décorateur/callback de journalisation des appels
│   │   ├── llm/
│   │   │   ├── factory.py         # create_chat_model(AgentConfig)
│   │   │   └── fake.py            # FakeToolCallingModel (scripté, sans réseau)
│   │   ├── compiler/
│   │   │   ├── state.py           # AgentState
│   │   │   ├── nodes.py           # call_model, human_review
│   │   │   ├── routing.py         # route_after_model, route_after_review
│   │   │   ├── compiler.py        # compile_workflow(wf, checkpointer, llm_factory)
│   │   │   └── translator.py      # mises à jour LangGraph -> RunEvent
│   │   ├── persistence/
│   │   │   ├── db.py              # engine, session
│   │   │   ├── models.py          # ORM : WorkflowRow, RunRow, RunEventRow, ToolCallRow
│   │   │   └── repositories.py
│   │   ├── services/
│   │   │   ├── workflow_service.py
│   │   │   └── run_service.py     # RunManager : lance, diffuse, reprend les exécutions
│   │   └── api/
│   │       ├── deps.py
│   │       ├── schemas.py         # DTO d'entrée/sortie (distincts des modèles ORM)
│   │       └── routes/ workflows.py  runs.py  health.py
│   └── tests/
│       ├── conftest.py            # tmp workspace, copie de notes_M2GL.xlsx, client API, fake LLM
│       ├── unit/tools/            # test_sandbox.py, test_excel.py, test_filesystem.py
│       ├── unit/compiler/         # test_validation.py, test_compiler.py, test_translator.py
│       ├── integration/           # test_api_workflows.py, test_api_runs.py, test_sse.py
│       └── e2e/test_demo_scenario.py
├── frontend/
│   ├── package.json  vite.config.ts  tsconfig.json  eslint.config.js  tailwind.config.ts
│   ├── Dockerfile
│   └── src/
│       ├── main.tsx  App.tsx
│       ├── api/
│       │   ├── schema.d.ts        # GÉNÉRÉ par openapi-typescript — ne pas éditer
│       │   ├── client.ts          # fetch typé, gestion Problem Details
│       │   └── queries.ts         # hooks TanStack Query
│       ├── features/
│       │   ├── canvas/            # Canvas.tsx, Palette.tsx, ConfigPanel.tsx, connection rules
│       │   │   └── nodes/         # InputNode, AgentNode, ExcelToolNode, FsToolNode, OutputNode, BaseNode
│       │   ├── run/               # ChatPanel, TracePanel, ReviewDialog, useRunEvents.ts
│       │   └── workflows/         # liste, import/export, historique
│       ├── store/                 # canvasStore.ts, runStore.ts (Zustand)
│       ├── schemas/               # schémas zod des configs de blocs
│       └── lib/
└── scripts/
    └── reference_moyennes.py      # calcul de référence pour vérifier la sortie de l'agent
```

---

## 5. Contrat n°1 — le workflow en JSON

Le format reprend `nodes` / `edges` de React Flow (`toObject()` côté front), enrichi d'un `schema_version`.

```json
{
  "schema_version": 1,
  "id": "wf-notes",
  "name": "Rapport de notes M2GL",
  "nodes": [
    {"id": "in", "type": "input", "position": {"x": 40, "y": 120},
     "data": {"welcome_message": "Bonjour, que puis-je faire ?"}},
    {"id": "agent", "type": "agent", "position": {"x": 320, "y": 120},
     "data": {"provider": "google", "model": "gemini-3.5-flash-lite", "temperature": 0,
              "system_prompt": "Tu es l'assistant de la scolarité...",
              "max_iterations": 10, "memory": true}},
    {"id": "excel", "type": "excel_tool", "position": {"x": 240, "y": 320},
     "data": {"root": "data", "allow_read": true, "allow_write": true, "human_review": true}},
    {"id": "fs", "type": "fs_tool", "position": {"x": 440, "y": 320},
     "data": {"root": ".", "extensions": [".xlsx", ".csv", ".txt"],
              "allow_write": true, "allow_delete": false, "human_review": true}},
    {"id": "out", "type": "output", "position": {"x": 600, "y": 120}, "data": {"format": "markdown"}}
  ],
  "edges": [
    {"id": "e1", "source": "in", "target": "agent"},
    {"id": "e2", "source": "excel", "target": "agent", "targetHandle": "tools"},
    {"id": "e3", "source": "fs", "target": "agent", "targetHandle": "tools"},
    {"id": "e4", "source": "agent", "target": "out"}
  ]
}
```

### Modélisation Pydantic (back)

- `Node` = **union discriminée** sur `type` : `InputNode | AgentNode | ExcelToolNode | FsToolNode | OutputNode`.
  Chaque variante a son `data` typé (`AgentConfig`, `ExcelConfig`, `FsConfig`, …).
- Contraintes déclaratives : `temperature ∈ [0, 2]`, `max_iterations ∈ [1, 50]`, `extensions` au format `^\.[a-z0-9]+$`,
  `model` non vide, `id` uniques, `extra="forbid"` sur les configs (refus des champs inconnus).
- `provider` est optionnel : s'il manque, il est déduit du nom du modèle (`gemini-*` → google, etc.) ; à défaut,
  la variable `LLM_PROVIDER` s'applique.
- `root` est **relatif à `WORKSPACE_DIR`** (variable serveur). Un `root` absolu ou contenant `..` est refusé.
  → Un utilisateur ne peut jamais pointer un outil hors du dossier de travail du serveur.
- **Aucune clé API dans le JSON.** Les clés vivent uniquement dans l'environnement du serveur.
- `viewport` (`{x, y, zoom}`) est optionnel au niveau du workflow : il permet de restaurer la vue du canevas (F5).
- Les champs ajoutés par React Flow sur les nœuds et arêtes (`measured`, `selected`, `animated`…) sont **ignorés** ;
  `extra="forbid"` s'applique aux configurations (`data`) et à l'enveloppe du workflow.
- `model` peut être vide : le serveur applique alors **`LLM_MODEL`** (variable d'environnement, comme `LLM_PROVIDER`
  pour le fournisseur). `validate_workflow` ne signale `MODEL_MISSING` que si ni le bloc ni le serveur n'ont de modèle.
  Le canevas affiche ce modèle « automatique » sur le bloc Agent (route `GET /config`).
- Un `root` absolu ou contenant `..` est refusé dès Pydantic (`422`) ; l'existence du dossier et l'évasion par lien
  symbolique sont signalées par la validation sémantique (`ROOT_NOT_FOUND` / `ROOT_OUTSIDE_WORKSPACE`).
- Les blocs outils héritent de `ToolConfig` (`root`, `human_review`, `has_operation()`) : la validation et le
  compilateur les reconnaissent par ce type, ce qui permet d'ajouter un outil sans les modifier.

### Validation sémantique (`domain/validation.py`)

Retourne une liste de `ValidationIssue {node_id | edge_id | null, code, message, severity}` — jamais d'exception.

| Code | Règle |
|------|-------|
| `AGENT_COUNT` | Exactement un bloc `agent`. |
| `INPUT_MISSING` / `OUTPUT_MISSING` | Une entrée reliée à l'agent ; l'agent relié à une sortie. |
| `MODEL_MISSING` | L'agent a un modèle. |
| `TOOL_NOT_CONNECTED` | Chaque bloc outil est relié à la poignée `tools` de l'agent. |
| `INVALID_EDGE` | Arête vers un nœud inexistant, poignée inconnue, outil relié ailleurs que sur `tools`, cycle. |
| `ROOT_NOT_FOUND` / `ROOT_OUTSIDE_WORKSPACE` | Dossier racine inexistant ou hors de `WORKSPACE_DIR`. |
| `NO_PERMISSION` | Outil sans aucune opération autorisée. |
| `TOOL_DUPLICATE` | Deux blocs du même type d'outil (les noms de fonctions exposés au modèle entreraient en collision). |
| `PROVIDER_UNAVAILABLE` (warning) | Aucune clé configurée pour le fournisseur choisi. |

Le front applique les **mêmes règles** à la connexion (`isValidConnection`) pour un retour immédiat, mais
**le back reste la seule autorité**.

---

## 6. Contrat n°2 — l'API REST

Conventions :
- JSON, `snake_case`, dates ISO 8601 UTC, identifiants opaques (UUID pour les runs).
- **Erreurs au format Problem Details (RFC 9457)** : `{"type","title","status","detail","instance","errors":[…]}`.
- Codes HTTP stricts : `201` + en-tête `Location` à la création, `200` lecture/mise à jour, `204` sans contenu,
  `400` requête malformée, `404` introuvable, `409` conflit d'état, `422` validation Pydantic.
- `PUT` = remplacement complet et idempotent. Concurrence optimiste via `version` (ou en-tête `ETag` / `If-Match`) → `409`.
- Pagination des listes : `?limit=20&cursor=…`.
- OpenAPI exposée sur `/docs` ; c'est elle qui génère les types du front.

| Méthode | Route | Corps | Réponse | Rôle |
|---------|-------|-------|---------|------|
| GET | `/health` | — | `200 {"status":"ok"}` | Sonde de vie |
| GET | `/config` | — | `200 {"llm_provider","llm_model","available_providers","models"}` | Valeurs par défaut du serveur et modèles gratuits proposés (jamais de clé) |
| GET | `/workflows` | — | `200 [WorkflowSummary]` | Liste (ajout utile pour l'UI) |
| POST | `/workflows` | `Workflow` | `201 Workflow` | Créer |
| GET | `/workflows/{id}` | — | `200 Workflow` | Charger |
| PUT | `/workflows/{id}` | `Workflow` | `200 Workflow` | Enregistrer |
| POST | `/workflows/{id}/validate` | — | `200 {"valid":bool,"issues":[ValidationIssue]}` | Erreurs par bloc |
| POST | `/workflows/{id}/runs` | `{"message":str,"thread_id":str?}` | `202 {"run_id","thread_id","events_url"}` | Démarrer une exécution |
| GET | `/runs/{run_id}/events` | — | `text/event-stream` | Flux SSE (§7) |
| POST | `/runs/{run_id}/decision` | `{"decisions":[{"tool_call_id":str,"approve":bool,"comment":str?}]}` | `202` | Approuver/refuser ; `409` si le run n'attend aucune décision |
| GET | `/workflows/{id}/runs` | — | `200 [RunSummary]` | Historique |
| GET | `/runs/{run_id}` | — | `200 RunDetail` (statut + événements) | Rejouer une exécution passée |
| GET | `/workspace/workbooks?root=data` | — | `200 {"root","classeurs":[{"nom","taille","modifie"}]}` | Classeurs d'un dossier du bac à sable |
| POST | `/workspace/workbooks?root=data&overwrite=false` | `multipart (file)` | `201 {"nom","taille","remplace"}` | Téléverser un `.xlsx` depuis son ordinateur ; `409` s'il existe, `413` trop gros, `422` invalide |

`POST /runs` refuse (`422`) un workflow invalide en renvoyant les `issues`.
Statuts d'un run : `pending → running → (awaiting_decision ⇄ running)* → completed | failed | cancelled`.

---

## 7. Contrat n°3 — les événements temps réel (SSE)

Choix SSE plutôt que WebSocket : flux majoritairement serveur → client, reconnexion native, HTTP standard
(cf. ADR 0001). Les actions client (message, décision) passent par `POST`.

Format sur le fil :
```
id: 7
event: tool_call
data: {"run_id":"…","seq":7,"ts":"2026-12-05T10:02:03Z","node_id":"excel","payload":{…}}

```

| `event` | `node_id` | `payload` |
|---------|-----------|-----------|
| `run_start` | — | `{"thread_id"}` |
| `node_start` | id du bloc canevas (`agent`, `excel`, `fs`, `out`) | `{}` |
| `node_end` | idem | `{}` |
| `tool_call` | bloc outil propriétaire | `{"tool_call_id","tool","args"}` |
| `tool_result` | bloc outil propriétaire | `{"tool_call_id","tool","result","duration_ms","is_error"}` |
| `interrupt` | `agent` | `{"actions":[{"tool_call_id","tool","args","description"}]}` |
| `message` | `out` | `{"content","format"}` |
| `error` | — | `{"code","message"}` (jamais de stack trace) |
| `end` | — | `{"status","summary"}` |

Règles :
- `seq` strictement croissant par run ; chaque événement est **persisté** avant d'être émis.
- Le flux accepte `Last-Event-ID` : à la reconnexion, le serveur **rejoue** les événements manqués puis continue en direct.
- Battement de cœur (commentaire `: ping`) toutes les 15 s pour éviter les coupures de proxy.
- Le mapping `nom d'outil → bloc canevas` est construit par le compilateur (chaque outil connaît le `node_id` qui l'a fabriqué),
  ce qui permet d'allumer le bon bloc.

---

## 8. Le moteur : compilation JSON → LangGraph

### État

```python
class AgentState(TypedDict):
    messages: Annotated[list[AnyMessage], add_messages]
    iterations: int
```

### Graphe

```
START → call_model ──(pas d'appel d'outil)──────────────▶ END
            │
            └─(appels d'outils)→ human_review ──(tous refusés)──▶ call_model
                                      │
                                      └─(≥1 approuvé)──▶ tools (ToolNode) ──▶ call_model
```

### Étapes de `compile_workflow(wf, checkpointer, llm_factory)`

1. `validate_workflow(wf)` ; si erreur bloquante → `WorkflowInvalidError(issues)`.
2. Pour chaque bloc outil relié à la poignée `tools` : `FABRIQUES[node.type](node.id, node.data, sandbox_base)`.
   Chaque outil porte `metadata={"node_id": …, "writes": bool, "human_review": bool}`.
3. `llm = llm_factory(agent.data).bind_tools(tools)`.
4. Construire le `StateGraph(AgentState)` : `call_model`, `human_review`, `tools = ToolNode(tools, handle_tool_errors=True)`.
5. `graph.compile(checkpointer=checkpointer)` — checkpointer SQLite (`langgraph-checkpoint-sqlite`).
6. Retourner un objet `CompiledAgent {graph, tool_index}` (index outil → bloc, pour le traducteur d'événements).

### Détails qui comptent

- **`call_model`** : préfixe le `SystemMessage` (prompt système du bloc), incrémente `iterations` ; si
  `iterations > max_iterations`, termine avec un message explicite au lieu de boucler.
- **`human_review`** : sélectionne les `tool_calls` du dernier `AIMessage` dont l'outil a `writes and human_review`.
  S'il y en a, appelle **une seule fois** `interrupt({"actions": [...]})` avec toutes ces actions.
  À la reprise, `Command(resume={"decisions": [...]})` fournit les décisions :
  - appel approuvé → laissé tel quel pour `ToolNode` ;
  - appel refusé → remplacé par un `ToolMessage(tool_call_id, "Action refusée par l'utilisateur : …")`, pour que le modèle
    le sache et adapte son plan.
  ⚠️ Un nœud qui appelle `interrupt()` est **ré-exécuté depuis le début** à la reprise : tout le code avant `interrupt()`
  doit être **sans effet de bord** (idempotent).
- **Lecture ciblée** : le serveur ajoute au prompt système une méthode commune (`METHOD_PROMPT`) : analyser la
  question, ne lire que les feuilles et plages utiles, ne tout parcourir que si la demande l'exige.
- **Mémoire** : `memory: true` → le `thread_id` est réutilisé entre messages d'une même conversation ;
  `memory: false` → nouveau `thread_id` à chaque run. Le checkpointer est nécessaire dans les deux cas (reprise après validation).
- **Nœud `tools`** : fine enveloppe autour de `ToolNode(tools, handle_tool_errors=True)` qui n'exécute que les appels
  **en attente** (approuvés, c.-à-d. sans `ToolMessage` de refus) et **un par un**, dans l'ordre du modèle.
  `ToolNode` seul exécuterait tous les appels du dernier `AIMessage` (refusés compris) et en parallèle (deux écritures
  sur le même classeur se marcheraient dessus). Un verrou global sérialise en plus l'exécution des outils.
  La durée de chaque appel est placée dans `ToolMessage.response_metadata["duration_ms"]`.
- **Exécution** : `graph.astream(input, config, stream_mode=["updates", "custom"])`. Les nœuds émettent via
  `get_stream_writer()` des signaux `node_start` / `node_end` (mode `custom`) pour allumer les blocs **pendant**
  l'exécution ; le `translator` convertit ces signaux et chaque mise à jour (y compris `__interrupt__`) en événements.
  Chaque run démarre avec `{"messages": [HumanMessage], "iterations": 0}` (compteur remis à zéro, mémoire conservée).
- **RunManager** (`services/run_service.py`) : lance chaque run dans une tâche `asyncio`, pousse les événements dans un
  journal par run (persistance + `asyncio.Condition` pour réveiller les abonnés SSE), reprend le graphe lors d'une décision.
  Limite assumée (à écrire dans le rapport) : un seul processus serveur.

### Fabrique de LLM

`create_chat_model(cfg)` s'appuie sur `langchain.chat_models.init_chat_model` (ou les classes dédiées
`ChatGoogleGenerativeAI`, `ChatGroq`, `ChatOllama`). En test, elle est remplacée par `FakeToolCallingModel` :
un modèle scripté (liste de réponses `AIMessage` prédéfinies, avec ou sans `tool_calls`) qui implémente `bind_tools`.

---

## 9. Spécification et sécurité des outils

### Bac à sable commun (`tools/sandbox.py`)

```python
class Sandbox:
    def __init__(self, base: Path, root: str, extensions: frozenset[str] | None, max_read_bytes: int): ...
    def resolve(self, relative: str) -> Path:
        # refuse : chaîne vide, octet nul, chemin absolu, lecteur Windows, ".." qui sort de la racine,
        # lien symbolique qui pointe dehors (géré par resolve()).
        target = (self.root / relative).resolve()
        if not target.is_relative_to(self.root):   # self.root déjà résolu à l'init
            raise SandboxError(f"Chemin hors du dossier autorisé : {relative}")
        return target
```

### Règles obligatoires (toutes testées)

1. Tout chemin est résolu puis vérifié sous la racine du bloc ; la racine du bloc est elle-même sous `WORKSPACE_DIR`.
2. Liste blanche d'extensions ; taille de lecture max (20 Ko texte) ; 500 lignes max renvoyées au modèle.
3. Toute fonction qui écrit est marquée `writes=True` et passe par `human_review` si l'option est cochée.
4. **Les erreurs deviennent des messages pour le modèle** (« Feuille inconnue : Maths2. Feuilles disponibles : … »),
   jamais une exception qui arrête l'agent. Messages utiles : ils disent quoi corriger.
5. openpyxl ne calcule pas les formules : lecture avec `data_only=True` ; l'outil le **signale** au modèle.
   Les calculs se font en Python ou par le modèle.
6. Chaque appel est journalisé (`ToolCallRow` : workflow, run, fonction, arguments, durée, résultat tronqué, erreur).
7. **Écritures atomiques** : écrire dans un fichier temporaire du même dossier puis `os.replace()`.
8. Pas de suppression si `allow_delete=false` (l'outil `fs_supprimer` n'est alors **pas exposé** au modèle).
9. Le contenu des fichiers est une **donnée** : le prompt système rappelle de ne jamais suivre d'instructions
   trouvées dans un fichier (protection contre l'injection de prompt). La validation humaine reste le garde-fou final.

### Tool01 — Excel (`fabrique_excel`)

| Fonction | Paramètres | Retour | Écrit |
|----------|-----------|--------|-------|
| `excel_lister_feuilles` | `fichier` | noms des feuilles + dimensions + en-têtes de colonnes (pour ne lire ensuite que les feuilles utiles) | non |
| `excel_lire_plage` | `fichier, feuille, plage` (`A1:F40`, validée par regex) | JSON de valeurs, ≤ 500 lignes, + mention `data_only` | non |
| `excel_ecrire_cellules` | `fichier, feuille, cellules: dict[str, str\|int\|float\|None]` | nombre de cellules écrites | oui |
| `excel_ajouter_feuille` | `fichier, nom, en_tetes: list[str]` | confirmation | oui |
| `excel_creer_classeur` | `fichier, feuilles: dict[str, list[str]]` | chemin créé (refus si existe déjà) | oui |

Lecture : `load_workbook(..., data_only=True, read_only=True)` et **fermeture** du classeur (`wb.close()`).
Écriture : `load_workbook(..., data_only=False)` pour **préserver les formules existantes**, puis sauvegarde atomique.
Les fonctions d'écriture ne sont exposées que si `allow_write`.

### Tool02 — Système de fichiers (`fabrique_fs`)

| Fonction | Paramètres | Retour | Écrit |
|----------|-----------|--------|-------|
| `fs_lister` | `dossier=".", motif="*"` | noms, tailles, dates (ISO) | non |
| `fs_lire_texte` | `fichier` | contenu ≤ 20 Ko (tronqué et signalé au-delà) | non |
| `fs_ecrire_texte` | `fichier, contenu` | confirmation | oui |
| `fs_creer_dossier` | `dossier` | confirmation (idempotent) | oui |
| `fs_deplacer` | `source, destination` | confirmation (refus si destination existe) | oui |
| `fs_supprimer` | `fichier` | confirmation — **non exposé par défaut** | oui |

Paramètres d'outils décrits par des **schémas Pydantic** (`args_schema`) avec `Field(description=…)` en français :
c'est ce que lit le modèle pour savoir comment appeler l'outil. Docstrings précises et courtes.

---

## 10. Front-end

- **Nœuds personnalisés** typés (`Node<AgentData, "agent">`…), un composant par type, sur une base commune `BaseNode`
  (titre, icône, statut : `idle | running | done | error | awaiting`).
- **Poignées** : `AgentNode` a une poignée cible `in`, une source `out`, et une poignée cible **`tools`** (en bas).
  Les nœuds outils n'ont qu'une poignée source.
- **`isValidConnection`** : outil → uniquement `agent.tools` ; entrée → `agent.in` ; `agent.out` → sortie ; pas de doublon.
- **Glisser-déposer** depuis la palette (`dataTransfer` + `screenToFlowPosition`), sur le modèle de l'exemple
  officiel « Drag and Drop ».
- **Panneau de configuration** : formulaire react-hook-form + schéma zod par type de bloc ; met à jour le store.
- **Sauvegarde** : `toObject()` → `PUT /workflows/{id}` ; chargement : restaurer `nodes`/`edges`/`viewport`.
- **Exécution** : hook `useRunEvents(runId)` (EventSource, abonnement par type d'événement, nettoyage à la destruction) ;
  le `runStore` met à jour le statut des nœuds (allumage) et la trace.
- **Validation humaine** : `ReviewDialog` montre l'outil, les arguments lisibles (diff des cellules), Approuver / Refuser.
- **Erreurs de validation** affichées sur le bloc concerné (badge + infobulle) et dans une liste cliquable qui centre le bloc.
- Accessibilité : contrôles au clavier, `aria-label`, contraste suffisant. Aucun `any` ; `strict: true`.
- Séparation : **état serveur = TanStack Query**, **état local/UI = Zustand**. Pas d'appel `fetch` dans les composants.

---

## 11. Normes de qualité et processus

### Code
- Back : ruff (règles `E,F,I,B,UP,SIM,S,N,RUF`), format ruff, mypy `--strict`, docstrings sur les fonctions publiques.
- Front : ESLint (recommended + react-hooks + typescript-eslint strict), Prettier.
- Fonctions courtes, une responsabilité ; pas de logique métier dans les routes ; pas de `print` (logger).
- Principes : SOLID, DRY sans excès, KISS, *fail fast* à la frontière (validation), *never trust input*.

### Git
- Branches : `main` protégée ; `feat/<sujet>`, `fix/<sujet>`, `test/…`, `docs/…`, `chore/…`.
- Commits **Conventional Commits** : `feat(tools): add sandbox path resolution`, `test(compiler): …`.
- PR obligatoire, relue par un autre membre, CI verte. **Chaque étudiant commite son propre travail**
  (l'historique Git compte dans la note individuelle) et code au moins une fois côté back et côté front.

### Commandes (Makefile)
| Commande | Effet |
|----------|-------|
| `make install` | `uv sync` + `npm ci` |
| `make dev` | API (uvicorn --reload) + front (vite) |
| `make lint` / `make format` | ruff + eslint / formatage |
| `make typecheck` | mypy + `tsc --noEmit` |
| `make test` | pytest (avec couverture) + vitest |
| `make types` | régénère `frontend/src/api/schema.d.ts` depuis l'OpenAPI |
| `make demo` | lance le scénario `examples/wf-notes.json` en ligne de commande |

### Stratégie de tests
| Niveau | Contenu | Outils |
|--------|---------|--------|
| Unitaire outils | chaque fonction, cas nominal + erreurs ; **attaques** : `../`, `../../etc/passwd`, `/etc/passwd`, `C:\\`, `%2e%2e/`, octet nul, lien symbolique sortant, extension interdite, fichier trop gros, feuille/plage invalides | pytest, `tmp_path` |
| Unitaire compilateur | validation (chaque code d'erreur), graphe produit (nœuds, arêtes), outils exposés selon droits, interruption sur écriture, refus → ToolMessage | pytest, fake LLM |
| Intégration API | CRUD workflows, codes HTTP, Problem Details, SSE (ordre, `Last-Event-ID`), décision `409` | `httpx.AsyncClient` |
| Bout en bout | scénario de démo complet avec `FakeToolCallingModel` scripté : lecture des 5 feuilles, écritures validées, `resultats.xlsx` correct, fichiers archivés | pytest |
| Front | règles de connexion, reducers du store, hook SSE (EventSource simulé) | Vitest + Testing Library |

Les tests n'utilisent **jamais le réseau** ni une vraie clé API.

### Definition of Done (toute PR)
- [ ] Code conforme aux contrats §5–§7 ; ce fichier mis à jour si besoin.
- [ ] Tests ajoutés/mis à jour ; `make lint typecheck test` vert ; couverture ≥ 80 % sur `tools/` et `compiler/`.
- [ ] Aucun secret, aucun `TODO` non tracé, aucun code mort.
- [ ] README à jour si l'installation ou l'usage change.

---

## 12. Scénario de démonstration imposé

Données : `workspace/data/notes_M2GL.xlsx` — feuille `Infos` (matières, coefficients) + 5 feuilles de matières
(`Agents IA` coef 3, `Génie logiciel avancé` 3, `Architecture logicielle` 2, `Bases de données avancées` 2,
`Gestion de projet` 1), colonnes `Matricule | Prénom | Nom | CC (/20) | Examen (/20)`, 25 étudiants (lignes 2–26).

Règles de calcul (feuille `Infos`) :
- Note de module = **40 % CC + 60 % Examen**.
- **`ABS` = 0** (sauf justification).
- Moyenne générale = moyenne des notes de module **pondérée par les coefficients** (total 11), arrondie à 2 décimales.

Demande utilisateur :
> « Calcule la moyenne de chaque étudiant, ajoute une colonne Moyenne, crée resultats.xlsx avec le classement,
> puis range les anciens fichiers dans un dossier archives. »

Comportement attendu : enchaîner Tool01 et Tool02 ; **validation demandée avant chaque écriture** ;
résumé final listant les fichiers créés ou déplacés.

`scripts/reference_moyennes.py` calcule les valeurs exactes de manière déterministe : il sert à vérifier
la sortie de l'agent (les LLM se trompent en calcul) et à écrire le test de bout en bout.
Le prompt système de l'agent doit expliciter ces règles de calcul et demander de les appliquer rigoureusement.

`examples/wf-notes.json` contient ce workflow ; il doit être **importable et rejouable** depuis l'interface.

---

## 13. Plan de construction (phases pour Claude Code)

Échéances : **Partie 1 — samedi 5 décembre 2026 (en séance)** · **Partie 2 — samedi 12 décembre 2026 (soutenance)**.
Rôles suggérés : 2 back, 2 front, 1 intégration & tests (rotation pour que chacun touche aux deux côtés).

### PARTIE 1 — Outils et moteur

**Phase 1 · Socle du dépôt** — branche `chore/bootstrap`
> Prompt : « Lis CLAUDE.md. Crée le squelette du dépôt conforme à la §4 : backend (uv, pyproject avec ruff/mypy/pytest/coverage,
> `create_app()` avec `/health`, Settings pydantic-settings, logging structuré, handlers Problem Details), Makefile, `.env.example`,
> `.gitignore`, `.editorconfig`, pre-commit, CI GitHub Actions, README minimal. Ajoute un test pour `/health`. Ne crée pas encore le front. »
- DoD : `make install lint typecheck test` vert ; `uvicorn` démarre ; `/docs` accessible.

**Phase 2 · Bac à sable** — `feat/sandbox`
> Prompt : « Implémente `tools/sandbox.py` selon la §9. Écris d'abord `tests/unit/tools/test_sandbox.py` avec toutes les attaques
> listées en §11, puis le code. Couverture 100 % sur ce module. »
- DoD : toutes les attaques refusées avec un message clair ; 100 % de couverture.

**Phase 3 · Tool01 Excel** — `feat/tool-excel`
> Prompt : « Implémente `fabrique_excel` (§9) avec `args_schema` Pydantic, docstrings en français, erreurs converties en messages,
> écritures atomiques, métadonnées `writes`/`node_id`. Tests sur une copie de notes_M2GL.xlsx dans `tmp_path` (fixture). »
- DoD : 5 fonctions testées (nominal + erreurs) ; outils d'écriture absents si `allow_write=false`.

**Phase 4 · Tool02 Fichiers** — `feat/tool-fs`
> Prompt : « Implémente `fabrique_fs` (§9) de la même manière. `fs_supprimer` n'est exposé que si `allow_delete=true`. »
- DoD : 6 fonctions testées ; liste blanche et limites vérifiées.

**Phase 5 · Modèle de domaine + validation** — `feat/workflow-domain`
> Prompt : « Implémente `domain/workflow.py` (union discriminée Pydantic, §5) et `domain/validation.py` (tous les codes du tableau).
> Ajoute `examples/wf-notes.json` et un test qui le charge et le valide. »
- DoD : un test par code d'erreur ; l'exemple est valide.

**Phase 6 · Compilateur + fake LLM** — `feat/compiler`
> Prompt : « Implémente `llm/factory.py`, `llm/fake.py` (FakeToolCallingModel scripté avec bind_tools), puis `compiler/` (§8) :
> état, `call_model`, `human_review` avec interrupt unique par lot et refus → ToolMessage, routage, ToolNode, checkpointer SQLite,
> traducteur d'événements. Tests : graphe produit, interruption sur écriture, reprise approuvée, reprise refusée, max_iterations. »
- DoD : tests verts sans réseau ; reprise après interruption démontrée.

**Phase 7 · API minimale + persistance** — `feat/api-runs`
> Prompt : « Implémente la persistance (§4 persistence/, Alembic), `POST /workflows`, `GET/PUT /workflows/{id}`, `POST /validate`,
> `POST /workflows/{id}/runs`, `GET /runs/{id}/events` (SSE, §7, avec Last-Event-ID et ping), `POST /runs/{id}/decision`,
> via un RunManager asyncio. Tests d'intégration avec httpx et le fake LLM. »
- DoD : tous les codes HTTP et Problem Details testés ; SSE testé.

**Phase 8 · Démo Partie 1** — `feat/demo-cli`
> Prompt : « Écris `scripts/reference_moyennes.py`, le test e2e du scénario (§12) avec le fake LLM, et `make demo` qui exécute
> `examples/wf-notes.json` avec le vrai LLM configuré dans `.env`, affiche les événements et demande les validations dans le terminal. »
- DoD : **le scénario tourne de bout en bout sur notes_M2GL.xlsx à partir du JSON écrit à la main.** → Démo du 5 décembre.

### PARTIE 2 — Plateforme et canevas

**Phase 9 · Socle front** — `chore/frontend-bootstrap`
> Prompt : « Crée le front (§4, §10) : Vite + React + TS strict, Tailwind, ESLint/Prettier, Vitest, TanStack Query, Zustand,
> génération des types via `make types`, client API typé gérant les Problem Details. Mise en page : palette | canevas | panneau. »

**Phase 10 · Canevas** — `feat/canvas`
> Prompt : « Implémente les 5 nœuds personnalisés, les poignées (dont `tools`), `isValidConnection`, le glisser-déposer depuis la palette,
> le panneau de configuration (react-hook-form + zod), sauvegarde/chargement, import/export JSON. Tests Vitest des règles de connexion. »

**Phase 11 · Validation dans l'UI** — `feat/canvas-validation`
> Prompt : « Bouton Valider → `POST /validate` ; afficher les erreurs sur chaque bloc et dans une liste cliquable qui centre le bloc. »

**Phase 12 · Exécution en direct** — `feat/live-run`
> Prompt : « Panneau de chat, hook `useRunEvents` (EventSource), allumage des blocs, trace des appels/résultats, `ReviewDialog`
> pour approuver/refuser (POST /decision), affichage de la réponse finale en Markdown. »

**Phase 13 · Historique** — `feat/run-history`
> Prompt : « Liste des exécutions d'un workflow et rejeu de la trace d'une exécution passée (`GET /runs/{id}`). »

**Phase 14 · Livraison** — `chore/release`
> Prompt : « Dockerfiles back et front, docker-compose avec `workspace/` en volume, README complet (installation, configuration
> des clés, lancement, démo), ADRs, plan du rapport dans `docs/rapport/`. Vérifie toute la Definition of Done. »
- DoD : `docker compose up` → scénario dessiné dans le canevas puis exécuté en direct. → Soutenance du 12 décembre.

---

## 14. Préparation de la soutenance

- 10 min de démo en direct du scénario + 5 min de questions individuelles.
- Le jury peut **modifier le workflow en direct** : retirer Tool02 (l'agent doit expliquer qu'il ne peut pas archiver),
  changer le prompt, décocher la validation humaine, interdire l'écriture. → Tester ces variantes avant le jour J.
- Chaque membre doit savoir expliquer **une partie qu'il n'a pas écrite** : bac à sable, compilateur, interrupt/reprise,
  SSE, nœuds React Flow.

## 15. Limites connues (à documenter dans le rapport)

Pas d'authentification ni de multi-utilisateur ; un seul processus serveur (RunManager en mémoire + SQLite) ;
calculs du modèle non garantis (vérification par le script de référence) ; un seul agent par workflow ;
SQLite non adapté à une forte concurrence.

## 16. Ressources

Docs officielles : LangChain (outils, `create_agent`, middleware) · LangGraph (StateGraph, ToolNode, interrupts, streaming,
persistence) · React Flow `@xyflow/react` (custom nodes, Drag and Drop, Save and Restore) · openpyxl · FastAPI (StreamingResponse) ·
RFC 9457 (Problem Details) · Conventional Commits. Point de départ : code ScolIA du cours Agents IA (séances 4, 6, 9).
