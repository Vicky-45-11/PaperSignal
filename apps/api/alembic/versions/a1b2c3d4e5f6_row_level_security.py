"""Row Level Security policies (Postgres only).

The API connects as the schema owner and enforces authorisation in code. These policies
are defence in depth for any other role that can reach the database (for example
Supabase's `authenticated` role via PostgREST): a row is visible only when its owner_id
matches the session's app.current_user_id, or auth.uid() on Supabase.

Revision ID: a1b2c3d4e5f6
Revises: fcc18b70f5b6
"""
from alembic import op

revision = "a1b2c3d4e5f6"
down_revision = "fcc18b70f5b6"
branch_labels = None
depends_on = None

OWNED = [
    "subjects", "syllabus_versions", "exam_papers", "extracted_questions", "analysis_jobs", "analysis_versions", "topic_clusters",
    "topic_corrections", "study_plans", "study_tasks", "focus_sessions", "mock_exams", "exam_attempts", "flashcards",
    "revision_events", "mastery_records", "answer_drafts", "reference_documents", "community_submissions", "notifications", "usage_records",
]


def upgrade():
    if op.get_bind().dialect.name != "postgresql":
        return
    op.execute("CREATE EXTENSION IF NOT EXISTS vector")
    for t in OWNED:
        op.execute(f"ALTER TABLE {t} ENABLE ROW LEVEL SECURITY")
        op.execute(
            f"CREATE POLICY owner_isolation ON {t} USING (owner_id = current_setting('app.current_user_id', true)) "
            f"WITH CHECK (owner_id = current_setting('app.current_user_id', true))"
        )
    op.execute("ALTER TABLE profiles ENABLE ROW LEVEL SECURITY")
    op.execute("CREATE POLICY owner_isolation ON profiles USING (user_id = current_setting('app.current_user_id', true))")


def downgrade():
    if op.get_bind().dialect.name != "postgresql":
        return
    for t in OWNED + ["profiles"]:
        op.execute(f"DROP POLICY IF EXISTS owner_isolation ON {t}")
        op.execute(f"ALTER TABLE {t} DISABLE ROW LEVEL SECURITY")
