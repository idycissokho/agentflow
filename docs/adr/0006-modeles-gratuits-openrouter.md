# ADR 0006 — Modèle automatique par défaut et catalogue de modèles gratuits (Groq, OpenRouter)

- Statut : accepté
- Date : 2026-12-04

## Contexte

Le projet est pédagogique : il doit tourner avec des modèles **gratuits**. Le bloc Agent affichait « aucun modèle »
tant qu'on n'avait pas tapé un identifiant exact, et les offres gratuites changent souvent (modèles ajoutés ou retirés).
Les tests avec un vrai modèle ont aussi montré que l'offre gratuite d'un seul fournisseur peut être trop limitée
(Groq : 8 000 jetons par minute sur `gpt-oss-120b`).

## Décision

- **Modèle automatique** : un bloc Agent dont le modèle est vide utilise `LLM_PROVIDER` / `LLM_MODEL` du serveur.
  C'est le choix présélectionné dans l'interface.
- **OpenRouter** devient un 4ᵉ fournisseur (`OPENROUTER_API_KEY`). Son API est compatible OpenAI : on utilise
  `langchain-openai` (`ChatOpenAI` avec `base_url=https://openrouter.ai/api/v1`). Seule dépendance ajoutée.
  Un identifiant se terminant par `:free` est attribué automatiquement à OpenRouter.
- **Catalogue dynamique** (`llm/catalog.py`, exposé par `GET /config`) : pour chaque fournisseur dont la clé est
  configurée, le serveur lit la liste de ses modèles et ne garde que les modèles gratuits capables d'appeler des
  outils (Groq : modèles de chat actifs ; OpenRouter : variantes `:free` avec `tools`). Résultat mis en cache
  10 minutes ; une panne réseau fait seulement disparaître le fournisseur concerné. Jamais de clé dans la réponse.
- Le formulaire de l'Agent remplace les champs « Fournisseur » + « Modèle » par **une seule liste** :
  « Automatique » puis les modèles gratuits groupés par fournisseur (un modèle inconnu reste affiché « personnalisé »).

## Conséquences

- On peut changer de modèle gratuit en un clic pour contourner une limite ou comparer les comportements.
- Les modèles proposés dépendent des clés présentes dans `.env` et de l'offre du moment.
- Les tests restent sans réseau : le catalogue reçoit un `fetch` simulé, et aucune clé n'est définie dans les
  tests d'API (aucun fournisseur n'est donc interrogé).
