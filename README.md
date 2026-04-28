# adahi-subscriber

Polls `https://adhahi.dz/api/v1/public/wilaya-quotas` every ~5 minutes and emails you when wilaya **24** flips to `available: true`.

## Setup

```bash
npm install
cp .env.example .env
# edit .env with your SMTP credentials and target email
npm start
```

## Gmail SMTP

1. Enable 2FA on your Google account.
2. Create an [App Password](https://myaccount.google.com/apppasswords).
3. Put the 16-char password into `SMTP_PASS` in `.env`.

## Behavior

- Polls every 5 minutes ± 30s jitter.
- Sends one email when wilaya 24 becomes available.
- Re-arms only after it goes back to unavailable.
- Exponential backoff on network errors (max 30 min).
- Honors `Retry-After` if the server returns 429.

## Run as a service

With pm2:

```bash
npm i -g pm2
pm2 start index.js --name adahi-subscriber
pm2 save
pm2 startup
```

## Configuration

All optional, set in `.env`:

| Variable | Default | Notes |
| --- | --- | --- |
| `WILAYA_CODE` | `24` | Wilaya code to watch |
| `POLL_INTERVAL_MS` | `300000` | Base poll interval (5 min) |
| `SMTP_HOST` | — | required |
| `SMTP_PORT` | `465` |  |
| `SMTP_SECURE` | `true` | `false` for STARTTLS on 587 |
| `SMTP_USER` / `SMTP_PASS` | — | required |
| `EMAIL_FROM` / `EMAIL_TO` | — | required |
