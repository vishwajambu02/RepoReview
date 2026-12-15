import hmac
import html
import os
import secrets
import time
import requests
from flask import Blueprint, request, jsonify
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired

import db

auth_bp = Blueprint("auth", __name__)

SECRET_KEY = os.environ.get("SECRET_KEY", "change-this-secret-key")
BREVO_API_KEY = (os.environ.get("BREVO_API_KEY") or "").strip()
SENDER_EMAIL = (os.environ.get("SENDER_EMAIL") or "").strip()  # Must be a verified sender in Brevo
SENDER_NAME = os.environ.get("SENDER_NAME", "RepoReview")
# The one email address that can open the admin dashboard (the email YOU sign in with).
ADMIN_EMAIL = (os.environ.get("ADMIN_EMAIL") or "").strip().lower()
# Set DEV_MODE=1 locally to print OTPs to the console instead of emailing them.
# Never set this on Render, otherwise OTPs go to the logs and nobody gets an email.
DEV_MODE = os.environ.get("DEV_MODE", "").strip().lower() in ("1", "true", "yes")

OTP_TTL = 600          # seconds a code stays valid
RESEND_COOLDOWN = 30   # seconds between codes for the same email
MAX_ATTEMPTS = 5       # wrong guesses allowed per code

serializer = URLSafeTimedSerializer(SECRET_KEY)
otp_store = {}


def is_admin_email(email):
    return bool(ADMIN_EMAIL) and (email or "").strip().lower() == ADMIN_EMAIL


class EmailError(Exception):
    """Carries a message that is safe to show to the user."""


def send_otp_email(to_email, name, code):
    if not BREVO_API_KEY or not SENDER_EMAIL:
        if DEV_MODE:
            print(f"[DEV MODE] OTP for {to_email}: {code}", flush=True)
            return
        print("[OTP] BREVO_API_KEY or SENDER_EMAIL is not set, so no email can be sent.", flush=True)
        raise EmailError("Email service is not configured on the server.")

    safe_name = html.escape(name)
    try:
        res = requests.post(
            "https://api.brevo.com/v3/smtp/email",
            headers={
                "api-key": BREVO_API_KEY,
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            json={
                "sender": {"name": SENDER_NAME, "email": SENDER_EMAIL},
                "to": [{"email": to_email, "name": name}],
                "subject": f"{code} is your RepoReview login code",
                "htmlContent": (
                    f"<p>Hi {safe_name},</p>"
                    f"<p>Your RepoReview login code is: <strong style='font-size:20px;'>{code}</strong></p>"
                    "<p>This code expires in 10 minutes.</p>"
                ),
            },
            timeout=15,
        )
    except requests.RequestException as e:
        print(f"[OTP] Could not reach Brevo: {e}", flush=True)
        raise EmailError("Could not reach the email service. Please try again.")

    if not res.ok:
        print(f"[OTP] Brevo error {res.status_code}: {res.text}", flush=True)
        try:
            detail = res.json().get("message", "")
        except ValueError:
            detail = ""
        raise EmailError(f"Email service rejected the request ({res.status_code}). {detail}".strip())

    print(f"[OTP] Brevo accepted email to {to_email}: {res.text}", flush=True)


def _prune_expired():
    now = time.time()
    for key in [k for k, v in otp_store.items() if now > v["expires"]]:
        del otp_store[key]


@auth_bp.route("/api/auth/send-otp", methods=["POST"])
def send_otp():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()[:100]
    email = (data.get("email") or "").strip().lower()

    if not name or "@" not in email:
        return jsonify({"error": "Enter a valid name and email."}), 400

    _prune_expired()
    now = time.time()
    existing = otp_store.get(email)
    if existing and now - existing["sent_at"] < RESEND_COOLDOWN:
        return jsonify({"error": "Please wait a few seconds before requesting another code."}), 429

    code = f"{secrets.randbelow(900000) + 100000}"

    try:
        send_otp_email(email, name, code)
    except EmailError as e:
        return jsonify({"error": str(e)}), 502

    # Only store the code once it has actually been sent.
    otp_store[email] = {
        "code": code,
        "name": name,
        "expires": now + OTP_TTL,
        "sent_at": now,
        "attempts": 0,
    }
    return jsonify({"message": "OTP sent"})


@auth_bp.route("/api/auth/verify-otp", methods=["POST"])
def verify_otp():
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    otp = (data.get("otp") or "").strip()
    remember = bool(data.get("remember", True))

    record = otp_store.get(email)
    if not record or time.time() > record["expires"]:
        otp_store.pop(email, None)
        return jsonify({"error": "OTP expired. Please request a new one."}), 400
    if record["attempts"] >= MAX_ATTEMPTS:
        otp_store.pop(email, None)
        return jsonify({"error": "Too many wrong attempts. Please request a new code."}), 429
    if not hmac.compare_digest(record["code"], otp):
        record["attempts"] += 1
        return jsonify({"error": "Incorrect OTP."}), 400

    del otp_store[email]
    token = serializer.dumps({"email": email, "name": record["name"]}, salt="reporeview-auth")

    # Save the login. A database problem must never stop someone from signing in.
    try:
        db.record_login(email, record["name"])
    except Exception as e:
        print(f"[DB] Could not record login for {email}: {e}", flush=True)

    return jsonify({
        "token": token,
        "user": {"name": record["name"], "email": email, "is_admin": is_admin_email(email)},
        "expires_in_days": 30 if remember else 1,
    })


def get_current_user(req):
    header = req.headers.get("Authorization", "")
    if not header.startswith("Bearer "):
        return None
    token = header.split(" ", 1)[1]
    try:
        return serializer.loads(token, salt="reporeview-auth", max_age=2592000)
    except (BadSignature, SignatureExpired):
        return None
