# ADR 0002 — Une seule interruption par lot d'écritures, refus transmis au modèle

- Statut : accepté
- Date : 2026-12-01

## Contexte

Un même message du modèle peut demander plusieurs appels d'outils, dont plusieurs écritures. LangGraph ré-exécute
depuis le début un nœud qui appelle `interrupt()` lors de la reprise.

## Décision

- Le nœud `human_review` rassemble **toutes** les écritures soumises à validation du dernier `AIMessage` et appelle
  `interrupt()` **une seule fois** avec la liste des actions.
- La reprise se fait avec `Command(resume={"decisions": [...]})`. Une décision absente vaut **refus**.
- Un appel refusé est remplacé par un `ToolMessage(status="error")` « Action refusée par l'utilisateur : <motif> »,
  pour que le modèle adapte son plan au lieu de réessayer.
- Le code placé avant `interrupt()` est sans effet de bord (il est rejoué à la reprise).

## Conséquences

- L'utilisateur valide un lot en une fois (moins de clics pendant la démo), action par action.
- Le refus est une information pour le modèle, pas une erreur bloquante (NF2).
