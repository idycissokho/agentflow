# ADR 0003 — Nœud `tools` séquentiel autour de `ToolNode`

- Statut : accepté
- Date : 2026-12-01

## Contexte

`ToolNode` exécute **tous** les appels du dernier `AIMessage`, refusés compris, et **en parallèle**. Deux écritures
sur le même classeur (`excel_creer_classeur` puis `excel_ecrire_cellules`) se marcheraient dessus : la seconde
peut s'exécuter avant la première, ou écraser son résultat.

## Décision

- Le nœud `tools` est une fine enveloppe : il n'exécute que les appels **en attente** (sans `ToolMessage`, donc
  approuvés) et **un par un, dans l'ordre du modèle**, chacun via `ToolNode(tools, handle_tool_errors=True)`.
- Un verrou global sérialise en plus l'exécution des fonctions d'outils (plusieurs runs simultanés).
- La durée de chaque appel est placée dans `ToolMessage.response_metadata["duration_ms"]`.

## Conséquences

- Ordre déterministe, aucune écriture perdue (test de concurrence dédié).
- Légère perte de parallélisme sur les lectures, sans effet visible à l'échelle du projet.
