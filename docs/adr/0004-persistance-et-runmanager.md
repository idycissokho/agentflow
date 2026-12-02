# ADR 0004 — SQLite synchrone et RunManager mono-processus

- Statut : accepté
- Date : 2026-12-01

## Contexte

Il faut persister workflows, exécutions, événements et journal d'outils, et reprendre une exécution après une
validation humaine. Le projet tourne sur un poste ou un conteneur unique.

## Décision

- SQLAlchemy 2 **synchrone** sur SQLite (mode WAL, `busy_timeout`), schéma de référence géré par Alembic.
- Checkpointer LangGraph `AsyncSqliteSaver` dans un fichier séparé.
- `RunManager` en mémoire : une tâche `asyncio` par exécution, un `asyncio.Condition` par run pour réveiller les
  abonnés SSE. Au démarrage, les runs restés ouverts sont marqués `cancelled`.

## Conséquences

- Installation sans serveur de base de données.
- **Limite assumée** : un seul processus serveur (pas de répartition de charge). Une validation en attente est
  perdue si le serveur redémarre (les événements, eux, restent consultables).
- SQLite n'est pas adapté à une forte concurrence d'écriture.
