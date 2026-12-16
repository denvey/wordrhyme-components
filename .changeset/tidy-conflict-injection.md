---
'@wordrhyme/auto-crud-server': patch
---

Keep create injection in upsert INSERT values, apply update injection only in conflict SET, and use physical column names for import conflict updates without overriding server-managed fields.
