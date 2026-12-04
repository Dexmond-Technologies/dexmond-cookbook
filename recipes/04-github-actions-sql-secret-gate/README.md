# 04 — GitHub Actions SQL Injection, PostgreSQL RLS & Secret PR Gate

Automatically fail pull requests when migrations miss `ENABLE ROW LEVEL SECURITY`, include destructive unguarded writes, or leak credentials.

```bash
# Test locally with zero signup:
python3 recipes/04-github-actions-sql-secret-gate/sql_audit.py --demo
```

Drop [`dexmond-pr-gate.yml`](./dexmond-pr-gate.yml) into `.github/workflows/` to gate every pull request automatically.
