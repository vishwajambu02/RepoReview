import os
import base64
import requests
from datetime import datetime, timezone
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS

import db
from auth import auth_bp, get_current_user
from admin import admin_bp

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# Only the files listed below are served to the public. (Serving the whole folder would
# expose source code and the database file.)
app = Flask(__name__, static_folder=None)
CORS(app)
app.register_blueprint(auth_bp)
app.register_blueprint(admin_bp)

try:
    db.init_db()
except Exception as e:  # The app should still start if the database is down.
    print(f"[DB] Could not initialise the database: {e}", flush=True)


@app.route("/")
def index():
    return send_from_directory(BASE_DIR, "index.html")


@app.route("/admin")
def admin_page():
    # The page itself is harmless; the data behind it needs the admin's login token.
    return send_from_directory(BASE_DIR, "admin.html")


@app.route("/css/<path:filename>")
def css_files(filename):
    return send_from_directory(os.path.join(BASE_DIR, "css"), filename)


@app.route("/js/<path:filename>")
def js_files(filename):
    return send_from_directory(os.path.join(BASE_DIR, "js"), filename)


GITHUB_TOKEN = os.environ.get("GITHUB_TOKEN")  # Optional: avoids GitHub's 60 req/hr rate limit
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY")  # Optional: adds AI README wording


def gh_headers():
    headers = {"Accept": "application/vnd.github+json"}
    if GITHUB_TOKEN:
        headers["Authorization"] = f"Bearer {GITHUB_TOKEN}"
    return headers


def get_ai_suggestions(repo_name, readme_text):
    if not GEMINI_API_KEY:
        return ""
    try:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={GEMINI_API_KEY}"
        prompt = (
            f"You are reviewing the GitHub repository '{repo_name}' for recruiter readiness. "
            "Based on this README, write a concise 2-3 sentence suggested improvement or sample intro paragraph:\n\n"
            f"{readme_text[:3000]}"
        )
        res = requests.post(url, json={"contents": [{"parts": [{"text": prompt}]}]}, timeout=10)
        if res.ok:
            return res.json()["candidates"][0]["content"]["parts"][0]["text"].strip()
    except Exception:
        pass
    return ""


@app.route("/api/review", methods=["POST"])
def review_repo():
    user = get_current_user(request)
    if not user:
        return jsonify({"error": "Please log in to review a repository."}), 401

    data = request.get_json() or {}
    owner = (data.get("owner") or "").strip()
    name = (data.get("name") or "").strip()
    if not owner or not name:
        return jsonify({"error": "Invalid repository owner or name."}), 400

    base = f"https://api.github.com/repos/{owner}/{name}"
    repo_res = requests.get(base, headers=gh_headers(), timeout=10)
    if repo_res.status_code == 404:
        return jsonify({"error": "Repository not found or is private."}), 404
    if not repo_res.ok:
        return jsonify({"error": f"GitHub API error ({repo_res.status_code})."}), 502

    repo_info = repo_res.json()

    # Fetch README
    readme_text = ""
    readme_res = requests.get(f"{base}/readme", headers=gh_headers(), timeout=10)
    if readme_res.ok:
        content = readme_res.json().get("content", "")
        readme_text = base64.b64decode(content).decode("utf-8", errors="ignore")
    readme_lower = readme_text.lower()

    # Fetch root file list
    tree_res = requests.get(f"{base}/contents", headers=gh_headers(), timeout=10)
    root_files = [item["name"].lower() for item in tree_res.json()] if tree_res.ok and isinstance(tree_res.json(), list) else []

    checks = []

    # 1. README explains the project (25 pts)
    if len(readme_text.strip()) >= 250:
        checks.append({"name": "README explains what the project does", "status": "pass", "points": 25, "max": 25, "note": "Detailed README found."})
    elif len(readme_text.strip()) > 0:
        checks.append({"name": "README explains what the project does", "status": "warn", "points": 12, "max": 25, "note": "README is very short. Expand what the app solves."})
    else:
        checks.append({"name": "README explains what the project does", "status": "fail", "points": 0, "max": 25, "note": "No README.md found."})

    # 2. Setup steps are given (20 pts)
    setup_keywords = ["install", "setup", "getting started", "pip install", "npm install", "requirements.txt", "run"]
    if any(k in readme_lower for k in setup_keywords):
        checks.append({"name": "Setup steps are given", "status": "pass", "points": 20, "max": 20, "note": "Installation or run instructions found."})
    else:
        checks.append({"name": "Setup steps are given", "status": "fail", "points": 0, "max": 20, "note": "Add installation and run commands to your README."})

    # 3. Screenshots or live link (20 pts)
    has_homepage = bool((repo_info.get("homepage") or "").strip())
    has_media = any(k in readme_lower for k in ["![", "<img", "screenshot", "demo", "render.com", "vercel.app", "netlify.app"])
    if has_homepage or has_media:
        checks.append({"name": "Screenshots or live link", "status": "pass", "points": 20, "max": 20, "note": "Visual preview or live demo link found."})
    else:
        checks.append({"name": "Screenshots or live link", "status": "fail", "points": 0, "max": 20, "note": "Add a screenshot or live deployment URL."})

    # 4. Clean files, no .env (20 pts)
    has_env = any(f == ".env" or f.startswith(".env.") and f != ".env.example" for f in root_files)
    has_gitignore = ".gitignore" in root_files
    if has_env:
        checks.append({"name": "Clean files, no .env", "status": "fail", "points": 0, "max": 20, "note": "Remove .env from the repository and add it to .gitignore."})
    elif has_gitignore:
        checks.append({"name": "Clean files, no .env", "status": "pass", "points": 20, "max": 20, "note": ".gitignore found and no .env secrets exposed."})
    else:
        checks.append({"name": "Clean files, no .env", "status": "warn", "points": 12, "max": 20, "note": "No .env exposed, but consider adding a .gitignore file."})

    # 5. Description and recent commits (15 pts)
    has_desc = bool((repo_info.get("description") or "").strip())
    pushed_at = repo_info.get("pushed_at")
    recent = False
    if pushed_at:
        pushed_dt = datetime.fromisoformat(pushed_at.replace("Z", "+00:00"))
        recent = (datetime.now(timezone.utc) - pushed_dt).days <= 180

    if has_desc and recent:
        checks.append({"name": "Description and recent commits", "status": "pass", "points": 15, "max": 15, "note": "Clear About description and recent activity."})
    elif has_desc or recent:
        checks.append({"name": "Description and recent commits", "status": "warn", "points": 8, "max": 15, "note": "Add a repository About description or recent updates."})
    else:
        checks.append({"name": "Description and recent commits", "status": "fail", "points": 0, "max": 15, "note": "Missing GitHub About description and recent commits."})

    total_score = sum(c["points"] for c in checks)

    # Save the review for the admin dashboard. A database problem must never break a review.
    try:
        db.record_review(user["email"], f"{owner}/{name}", total_score)
    except Exception as e:
        print(f"[DB] Could not record review: {e}", flush=True)

    # Pick the highest-impact missing item for "Fix these first"
    unpassed = sorted([c for c in checks if c["status"] != "pass"], key=lambda x: x["max"] - x["points"], reverse=True)
    fix_first = unpassed[0]["note"] if unpassed else "Nothing urgent. Your repository looks ready for recruiters!"

    return jsonify({
        "repo": f"{owner}/{name}",
        "score": total_score,
        "checks": checks,
        "fix_first": fix_first,
        "ai_suggestions": get_ai_suggestions(f"{owner}/{name}", readme_text)
    })


if __name__ == "__main__":
    app.run(debug=True, port=5000)
