# Plan du rapport (5 à 8 pages)

1. **Introduction** (½ page) — Le besoin : composer un agent sans coder, garder l'humain dans la boucle.
   Différence avec n8n : le canevas décrit la composition, le LLM décide de l'ordre.
2. **Architecture** (1 page) — Schéma d'ensemble, couches du back, découpage du front, trois contrats
   (JSON du workflow, API REST, événements SSE). Renvoi vers `docs/architecture.md`.
3. **Le moteur** (1 page ½) — Compilation JSON → LangGraph, boucle ReAct, interruption et reprise
   (ADR 0002), exécution séquentielle des outils (ADR 0003), traduction en événements, `RunManager`.
4. **Sécurité des outils** (1 page) — Bac à sable, attaques testées, liste blanche, limites, validation humaine,
   injection de prompt (le contenu des fichiers est une donnée), écritures atomiques, refus des formules.
5. **Interface** (1 page) — Canevas React Flow, règles de connexion partagées, validation par bloc,
   exécution en direct, fenêtre de validation, historique. Captures d'écran.
6. **Qualité** (1 page) — Stratégie de tests (unitaires, intégration, bout en bout avec modèle simulé, front),
   chiffres de couverture, lint et typage stricts, CI, Conventional Commits.
7. **Démonstration** (½ page) — Scénario des notes, vérification par `scripts/reference_moyennes.py`,
   variantes testées (retrait de Tool02, validation humaine décochée, écriture interdite).
8. **Limites et perspectives** (½ page) — Mono-processus, SQLite, pas d'authentification, un agent par workflow,
   calculs du modèle non garantis ; pistes : multi-agents, base serveur, file de tâches, comptes utilisateurs.
9. **Répartition du travail** (¼ page) — Qui a fait quoi, avec renvoi à l'historique Git.
