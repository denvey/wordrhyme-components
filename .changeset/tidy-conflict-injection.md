---
'@wordrhyme/auto-crud-server': patch
---

Keep create injection in upsert INSERT values, apply update injection only in conflict SET, and use physical column names for import conflict updates without overriding server-managed fields.

Preserve an explicit upsert conflict key across lookup, authorization and INSERT; allow create injection to generate an omitted key, and keep conflict updates from changing row identity.
