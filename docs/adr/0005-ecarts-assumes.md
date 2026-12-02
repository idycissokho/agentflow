# ADR 0005 — Écarts assumés par rapport à CLAUDE.md

- Statut : accepté
- Date : 2026-12-02

| Sujet | Écart | Raison |
|-------|-------|--------|
| `model` de l'agent | Peut être vide à l'enregistrement | Permet d'enregistrer un brouillon ; `MODEL_MISSING` est alors signalé par la validation (sinon ce code ne pourrait jamais apparaître). |
| Code `TOOL_DUPLICATE` | Ajouté | Deux blocs du même outil exposeraient deux fonctions de même nom au modèle. |
| `max_iterations` de l'exemple | 30 au lieu de 10 | Le scénario demande ~6 lectures puis plusieurs écritures et déplacements. |
| Écriture de formules | Refusée par Tool01 | Une formule n'est pas recalculée par openpyxl (lecture vide) et ouvre la porte à l'injection de formules. |
| TypeScript | 5.9 au lieu de 7 | typescript-eslint n'accepte que < 6.1, openapi-typescript exige 5.x. |
| `cryptography` | < 49 | Les versions suivantes n'ont plus de binaire pour macOS Intel. |
| React Flow | v13 au lieu de v12 | Dernière version stable ; `onNodesChange` reçoit un `NodeChangeset` (`applyTo`). |
| Journal des appels (NF3) | Alimenté par le RunManager | Il dispose du run, du workflow, des arguments et de la durée au même endroit. |
