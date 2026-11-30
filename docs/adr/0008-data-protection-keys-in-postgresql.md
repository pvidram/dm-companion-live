# 8. Keep the Data Protection keys in PostgreSQL

* Status: Accepted
* Date: 2026-11-30

Source: [Plan 5a design](../superpowers/specs/2026-11-30-plan-5a-container-image-design.md) §3.1.

## Context and Problem Statement

ASP.NET Core Data Protection signs and encrypts the DM cookie, the antiforgery tokens and the guest tokens. By default the keys live in memory or in a folder of the container. The app runs in a container that is restarted on every deploy and scales to zero, so every restart would sign out the DM and invalidate the players' tokens in the middle of a game.

## Considered Options

* Keys in PostgreSQL, through `PersistKeysToDbContext` on the existing `AppDbContext`.
* Keys in a file volume mounted in the container (Container Apps would need Azure Files).
* Keys in Azure Blob Storage, protected with Azure Key Vault.

## Decision Outcome

Chosen: PostgreSQL. The database is already there, needs no new service or account, and works the same locally, in CI and in production. The application name is fixed (`dm-companion-live`) so every instance shares the key ring.

### Consequences

* Good: sign-ins and guest tokens survive restarts, deploys and scale to zero; a second replica would share the keys.
* Good: no new infrastructure; tested with two app instances on one database.
* Bad: the keys are not encrypted at rest by Data Protection (ASP.NET Core logs a warning that no XML encryptor is configured). Anyone with database access could forge cookies. Accepted for a demo; Key Vault protection can be added later without changing the storage.
