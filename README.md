<div align="center">

# 🔍 RepoReview

### Paste a GitHub link. Find out if your repo is ready for recruiters.

Get an instant score out of 100, a prioritized "fix these first" list, and AI-written README wording, in seconds.

[![Live Demo](https://img.shields.io/badge/Live%20Demo-reporeview--rykb.onrender.com-46E3B7?style=for-the-badge&logo=render&logoColor=white)](https://reporeview-rykb.onrender.com)

![Python](https://img.shields.io/badge/Python-3.10+-3776AB?logo=python&logoColor=white)
![Flask](https://img.shields.io/badge/Flask-backend-000000?logo=flask&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-vanilla-F7DF1E?logo=javascript&logoColor=black)
![Deployed on Render](https://img.shields.io/badge/Deployed%20on-Render-46E3B7?logo=render&logoColor=white)

</div>

<!-- Add a screenshot or GIF of the report screen here:
![RepoReview report screen](docs/screenshot.png)
-->

---

## 💡 Why RepoReview?

A recruiter opens your GitHub profile and gives each repository only a few seconds. A missing README, no setup steps, or a stray `.env` file can end the review before they see your code.

RepoReview checks the things recruiters notice first, tells you exactly what to fix, and lets you re-run the check until your score goes up.

## ✨ Features

- **Instant recruiter-readiness score.** Five weighted checks, scored out of 100.
- **"Fix these first" priority.** The single change that gains you the most points, surfaced at the top.
- **AI README suggestions.** Optional Gemini-powered intro wording based on your actual README.
- **Review history.** See how your score improves across repeated reviews of the same repo.
- **Passwordless sign-in.** Email OTP login, with no passwords to create or leak.
- **Admin dashboard.** A private page that lists every user who signed in, with login counts and recent reviews, plus CSV export.
- **Celebration at 75+.** Confetti when your repo is recruiter-ready. 🎉
- **Responsive UI.** Clean, fast and built with vanilla HTML, CSS and JavaScript.

## 📊 What it checks

| Check | Points | What RepoReview looks for |
|---|:---:|---|
| README explains the project | 25 | A README with enough detail to explain what the app solves |
| Setup steps are given | 20 | Install and run instructions a visitor can follow |
| Screenshots or live link | 20 | A homepage URL, images, or a demo link |
| Clean files, no `.env` | 20 | No committed secrets, and a `.gitignore` in place |
| Description and recent commits | 15 | A GitHub About description and activity in the last 180 days |

## 🛠️ Tech stack

| Layer | Tools |
|---|---|
| Backend | Python, Flask, Flask-CORS, Gunicorn |
| Frontend | HTML, CSS, vanilla JavaScript |
| Auth | Email OTP via [Brevo](https://www.brevo.com) API, signed session tokens (`itsdangerous`) |
| Database | PostgreSQL in production, SQLite locally (via SQLAlchemy) |
| Data sources | GitHub REST API |
| AI (optional) | Google Gemini API |
| Hosting | Render |

## 🚀 Getting started

### 1. Clone and install

```bash
git clone https://github.com/vishwajambu02/RepoReview.git
cd RepoReview
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
```

### 2. Set environment variables

Create a `.env` file or export these in your shell (never commit them):

| Variable | Required | Purpose |
|---|:---:|---|
| `SECRET_KEY` | Yes | Signs login tokens. Use a long random string. |
| `BREVO_API_KEY` | In production | Brevo API key (starts with `xkeysib-`) for sending OTP emails |
| `SENDER_EMAIL` | In production | A sender address verified in Brevo |
| `SENDER_NAME` | No | Display name on OTP emails (default: `RepoReview`) |
| `DATABASE_URL` | In production | Postgres connection string (for example from [Neon](https://neon.tech)). If unset, a local SQLite file is used. |
| `ADMIN_EMAIL` | For the dashboard | The email you sign in with. Only this account can open `/admin`. |
| `GITHUB_TOKEN` | No | Raises the GitHub API limit from 60 to 5,000 requests per hour |
| `GEMINI_API_KEY` | No | Enables AI-suggested README wording |
| `DEV_MODE` | No | Set to `1` locally to print OTPs in the console instead of emailing them |

> 💡 For local development, set `DEV_MODE=1` and you can sign in without configuring Brevo. The OTP appears in your terminal.

### 3. Run it

```bash
python app.py
```

Open **http://localhost:5000** and paste any public GitHub repository.

## ☁️ Deploy on Render

1. Create a new **Web Service** from this repository.
2. **Build command:** `pip install -r requirements.txt`
3. **Start command:** `gunicorn app:app --workers 1`
4. Add the environment variables above (do **not** set `DEV_MODE`).
5. In Brevo, verify your sender address and check that **Authorized IPs** isn't blocking Render.

> OTPs are held in memory, so keep `--workers 1`.

> Render's disk is wiped on every deploy, so user data must live in an external Postgres database. Set `DATABASE_URL` to its connection string.

## 🛡️ Admin dashboard

Set `ADMIN_EMAIL` to the email you sign in with, sign in on the site, and an **Admin** link appears in the top bar (or open `/admin` directly). The dashboard shows:

- Total users, new users this week, users active in the last 24 hours, and total reviews
- A searchable table of everyone who has signed in (name, email, first and last login, login count, reviews run)
- The most recent repository reviews and their scores
- One-click CSV export of the user list

Only the account matching `ADMIN_EMAIL` can read this data. The check runs on the server for every request.

User data is limited to name, email and login/review activity. Only collect what you need, and delete a person's data if they ask.

## 🔌 API

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/auth/send-otp` | Send a 6-digit login code to an email address |
| `POST` | `/api/auth/verify-otp` | Verify the code and receive a session token |
| `POST` | `/api/review` | Score a repository (requires `Authorization: Bearer <token>`) |
| `GET` | `/api/admin/overview` | Users, stats and recent reviews (admin only) |

## 📁 Project structure

```
RepoReview/
├── app.py            # Flask app and repository scoring logic
├── auth.py           # OTP email login and session tokens
├── db.py             # Database models and queries (users, reviews)
├── admin.py          # Admin-only API
├── admin.html        # Admin dashboard page
├── index.html        # Single-page frontend
├── css/style.css     # Styling
├── js/app.js         # UI logic, routing, history
└── requirements.txt
```

## 🗺️ Roadmap

- [ ] Shareable score badge for your own README
- [ ] Checks for tests, license and CI
- [ ] Review all of a user's repositories at once
- [ ] Persistent history synced across devices

## 👤 Author

Built by **Vishwa Jambu**, B.Tech CSE student at Parul University.

[![GitHub](https://img.shields.io/badge/GitHub-vishwajambu02-181717?logo=github)](https://github.com/vishwajambu02)

---

<div align="center">

If RepoReview helped you, give it a ⭐

</div>
