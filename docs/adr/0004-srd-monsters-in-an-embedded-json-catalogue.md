# 4. Serve SRD monsters from an embedded JSON catalogue loaded in memory

* Status: Accepted
* Date: 2026-11-27

Recorded retroactively on 2026-11-30 from [the Plan 3 design](../superpowers/specs/2026-11-27-plan-3-srd-monsters-design.md) (§2 and §3).

## Context and Problem Statement

The app needs the 330 monsters of the SRD 5.2.1 in English and Spanish, searchable by name in both languages. The data is read-only and the sources are third-party.

## Considered Options

* A database table filled by a seeder and a migration (the first spec's project tree still mentions "SRD seeding"), possibly with a Postgres extension for search.
* A normalized `srd-monsters.json` embedded in Infrastructure and loaded into an in-memory `ISrdCatalog` singleton at startup.

## Decision Outcome

Chosen: the embedded JSON catalogue, because the data is small and read-only and the MVP runs one replica.

* `tools/DmCompanionLive.SrdImport` builds the file by hand (not in CI) from two sources pinned to commits: the Spanish pack from dm-companion (generated from compendio-srd) and the TidyTuesday 2025-05-27 dataset. They are merged by English name; the importer fails if a name is missing, so there is no Spanish fallback. Both names live in one record (`name { en, es }`).
* Search ignores case and accents and ranks exact, prefix, then substring matches.
* A missing or malformed resource fails startup.
* Content is CC-BY-4.0; attribution is in [NOTICE.md](../../NOTICE.md).

### Consequences

* Good: no table, seeder, migration or extension to maintain; deterministic output keeps diffs readable.
* Bad: no typo tolerance.
* Bad: favourites and templates validate slugs against the catalogue, not with a foreign key, so a favourite whose slug disappears after a new import is skipped silently.
* Bad: regenerating the data needs a local clone of dm-companion for the Spanish pack.
