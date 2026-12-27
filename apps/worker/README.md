# apps/worker

The background worker shares its code with the API (`apps/api/papersignal/jobs`), so it has no
source of its own. It claims jobs from the durable Postgres queue (`analysis_jobs`, using
`FOR UPDATE SKIP LOCKED`), parses each document in a sandboxed subprocess, and runs analyses.

Run it from `apps/api`:

```bash
python -m papersignal.jobs.worker        # one worker process; start several for concurrency
```

In Docker it uses the API image with a different command (see `infrastructure/docker/compose.yml`).
For a single-process development setup, start the API with `PAPERSIGNAL_INLINE_WORKER=1` instead.
