"""Small database layer for RepoReview.

Uses Postgres when DATABASE_URL is set (recommended on Render, because Render's
own disk is wiped on every deploy) and falls back to a local SQLite file so the
app still runs on your laptop with zero setup.
"""
import os
from datetime import datetime, timedelta, timezone

from sqlalchemy import (
    Column, DateTime, Integer, MetaData, String, Table,
    create_engine, func, insert, select, update,
)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))


def _database_url():
    url = os.environ.get("DATABASE_URL", "").strip()
    if not url:
        return f"sqlite:///{os.path.join(BASE_DIR, 'reporeview.db')}"
    # Hosts hand out "postgres://" or "postgresql://"; SQLAlchemy needs the driver name too.
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


engine = create_engine(_database_url(), pool_pre_ping=True, pool_recycle=300)
metadata = MetaData()

users = Table(
    "users", metadata,
    Column("email", String(320), primary_key=True),
    Column("name", String(200), nullable=False),
    Column("first_login", DateTime, nullable=False),
    Column("last_login", DateTime, nullable=False),
    Column("login_count", Integer, nullable=False, default=1),
)

reviews = Table(
    "reviews", metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("email", String(320), nullable=False, index=True),
    Column("repo", String(300), nullable=False),
    Column("score", Integer, nullable=False),
    Column("created_at", DateTime, nullable=False),
)


def _now():
    # Stored as naive UTC; converted to the viewer's local time in the browser.
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _iso(dt):
    return dt.isoformat() + "Z" if dt else None


def init_db():
    metadata.create_all(engine)


def record_login(email, name):
    now = _now()
    with engine.begin() as conn:
        exists = conn.execute(select(users.c.email).where(users.c.email == email)).first()
        if exists:
            conn.execute(
                update(users)
                .where(users.c.email == email)
                .values(name=name, last_login=now, login_count=users.c.login_count + 1)
            )
        else:
            conn.execute(
                insert(users).values(
                    email=email, name=name, first_login=now, last_login=now, login_count=1
                )
            )


def record_review(email, repo, score):
    with engine.begin() as conn:
        conn.execute(
            insert(reviews).values(email=email, repo=repo[:300], score=int(score), created_at=_now())
        )


def list_users():
    per_user = (
        select(reviews.c.email, func.count().label("n"))
        .group_by(reviews.c.email)
        .subquery()
    )
    query = (
        select(
            users.c.email, users.c.name, users.c.first_login, users.c.last_login,
            users.c.login_count, func.coalesce(per_user.c.n, 0).label("reviews"),
        )
        .select_from(users.outerjoin(per_user, per_user.c.email == users.c.email))
        .order_by(users.c.last_login.desc())
    )
    with engine.connect() as conn:
        rows = conn.execute(query).all()
    return [
        {
            "email": r.email,
            "name": r.name,
            "first_login": _iso(r.first_login),
            "last_login": _iso(r.last_login),
            "login_count": r.login_count,
            "reviews": r.reviews,
        }
        for r in rows
    ]


def list_reviews(limit=200):
    query = (
        select(reviews.c.email, reviews.c.repo, reviews.c.score, reviews.c.created_at)
        .order_by(reviews.c.created_at.desc())
        .limit(limit)
    )
    with engine.connect() as conn:
        rows = conn.execute(query).all()
    return [
        {"email": r.email, "repo": r.repo, "score": r.score, "created_at": _iso(r.created_at)}
        for r in rows
    ]


def get_stats():
    now = _now()
    with engine.connect() as conn:
        total_users = conn.execute(select(func.count()).select_from(users)).scalar() or 0
        total_reviews = conn.execute(select(func.count()).select_from(reviews)).scalar() or 0
        new_week = conn.execute(
            select(func.count()).select_from(users).where(users.c.first_login >= now - timedelta(days=7))
        ).scalar() or 0
        active_day = conn.execute(
            select(func.count()).select_from(users).where(users.c.last_login >= now - timedelta(days=1))
        ).scalar() or 0
    return {
        "total_users": total_users,
        "new_this_week": new_week,
        "active_24h": active_day,
        "total_reviews": total_reviews,
    }
