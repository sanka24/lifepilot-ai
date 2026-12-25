# LifePilot AI

**Speak naturally. Organize your day. Stay in control.**

LifePilot AI is a privacy-conscious daily organizer: tasks, reminders with
alert sounds, manual expense tracking, a daily briefing, and a
natural-language assistant that always asks for confirmation before saving.

**Live:** https://lifepilot-ai-orcin.vercel.app

## Features

- Signup with mobile number + OTP, or email + password; login with session
- Dashboard with daily briefing and animated stats
- Tasks and reminders with edit, priority, category and recurrence
- Reminder alerts: beep, chime, temple bell, ringtone, alarm,
  vibration-only or silent (alerts ring while the app/tab is open)
- Expense tracking with monthly budget and category breakdown
- AI assistant: type or speak a command, preview, confirm, then save
- Voice input and spoken briefing in English, हिन्दी and मराठी
- Smart daily plan, family management, data export and account delete
- Premium plan screen (pilot — no payment is taken)

## Tech

- HTML / CSS / JavaScript frontend (`index.html`)
- Node.js serverless API on Vercel (`api/data.js`)
- Private Vercel Blob storage, per-user data
- Passwords and OTPs stored only as salted scrypt hashes;
  session tokens stored only as hashes

## Run / deploy

```bash
npm install
vercel deploy --prod
```

Requires a Vercel Blob store connected to the project
(`BLOB_READ_WRITE_TOKEN` is provided by Vercel — never commit it).

## Honest limitations

- OTP is currently a **demo OTP shown on screen**; connect a real SMS
  provider (MSG91/Twilio) before public launch.
- Reminder alerts ring while the app/tab is open; phone push
  notifications need a native app.

Built by Sanket More.
