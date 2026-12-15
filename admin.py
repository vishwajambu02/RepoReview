from flask import Blueprint, jsonify, request

import db
from auth import get_current_user, is_admin_email

admin_bp = Blueprint("admin", __name__)


@admin_bp.route("/api/admin/overview")
def overview():
    user = get_current_user(request)
    if not user:
        return jsonify({"error": "Please log in."}), 401
    # The email is re-checked on every request, so removing ADMIN_EMAIL revokes access at once.
    if not is_admin_email(user.get("email")):
        return jsonify({"error": "Admins only."}), 403

    try:
        payload = {
            "stats": db.get_stats(),
            "users": db.list_users(),
            "reviews": db.list_reviews(200),
        }
    except Exception as e:
        print(f"[DB] Admin overview failed: {e}", flush=True)
        return jsonify({"error": "Could not read the database. Check DATABASE_URL."}), 500

    resp = jsonify(payload)
    resp.headers["Cache-Control"] = "no-store"
    return resp
