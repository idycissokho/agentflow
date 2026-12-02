# ADR 0001 — SSE plutôt que WebSocket pour les événements d'exécution

- Statut : accepté
- Date : 2026-12-01

## Contexte

Pendant une exécution, le serveur pousse au front une suite d'événements (allumage des blocs, appels d'outils,
résultats, demande de validation, réponse finale). Les actions du client (envoyer un message, approuver ou refuser)
sont rares et ponctuelles.

## Décision

Le flux est diffusé en **Server-Sent Events** (`GET /runs/{id}/events`, `text/event-stream`). Les actions du client
passent par des `POST` classiques (`/workflows/{id}/runs`, `/runs/{id}/decision`).

Chaque événement porte un `id` égal à son `seq` et il est **persisté avant d'être émis**. À la reconnexion, le
navigateur renvoie `Last-Event-ID` et le serveur rejoue les événements manqués depuis la base, puis continue en direct.
Un commentaire `: ping` est envoyé toutes les 15 s pour éviter les coupures des proxys.

## Conséquences

- HTTP standard : fonctionne derrière nginx (`proxy_buffering off`) et le proxy de Vite, sans mise à niveau de protocole.
- Reconnexion et reprise gratuites côté navigateur (`EventSource`).
- Flux unidirectionnel : suffisant ici, les décisions sont des requêtes indépendantes, idempotentes et testables.
