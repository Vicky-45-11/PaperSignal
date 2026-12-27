# Decisions

Short records of choices that differ from the original brief or that a future maintainer will ask about.

1. **Local embeddings (`lsa-hash-v1`) by default.** Model downloads (Hugging Face) were blocked in the build environment, so sentence-transformers could not be evaluated. Hashed TF-IDF + LSA runs anywhere, is deterministic, and reached 0.949 primary topic accuracy on the synthetic corpus. The sentence-transformers provider remains available behind a setting.
2. **Postgres job queue instead of Redis.** `FOR UPDATE SKIP LOCKED` gives durable, idempotent jobs with retries and dead-lettering without another service. Revisit at high volume.
3. **Local file storage instead of Supabase Storage or S3.** Private per-owner directories with signed, expiring links keep the stack self-contained. `storage.py` is a small interface to swap for an object store.
4. **Own auth instead of a hosted provider.** Argon2id, HttpOnly cookie sessions with revocation, double-submit CSRF. Avoids sending student data to a third party; email verification and password reset still need an email provider.
5. **No GSAP or Lenis.** Motion (the library) and CSS cover the intro and scroll effects with less weight; native scrolling is kept for accessibility.
6. **The "gap" component became "consistency".** The brief listed a 5% gap weight. Rewarding a topic for being absent is the gambler's fallacy, so the component instead measures how evenly a topic has appeared, and absence can only lower it.
7. **Signal Score shown against baselines, including losses.** On the synthetic corpus the score beats historical frequency at top 5 but trails it slightly at top 8 and 10. The landing page and methodology say so.
8. **Language model optional, default off.** Every feature works deterministically; Claude only phrases answers from retrieved evidence. Default model `claude-opus-5-6` (30-day retention requirement documented).
9. **TypeScript pinned to 6.0.** typescript-eslint does not support TypeScript 7 yet, so the web app uses 6.0.3 to keep linting working.
10. **Static demo snapshot for the landing page.** The landing visualisations read a JSON export of a real analysis, so the marketing site works even if the API is down.
11. **`/app` and `/demo` share components.** One implementation per screen, switched by a workspace context, so the public demo always matches the real product.
