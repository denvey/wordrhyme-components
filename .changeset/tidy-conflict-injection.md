---
'@wordrhyme/auto-crud-server': patch
---

Keep create injection in upsert INSERT values, apply update injection only in conflict SET, and use physical column names for import conflict updates without overriding server-managed fields.

Preserve an explicit upsert key across lookup, authorization and INSERT. Allow create injection to generate an omitted key. Keep row identity stable during conflict updates in both upsert and import, and respect Drizzle's column casing configuration during import.
