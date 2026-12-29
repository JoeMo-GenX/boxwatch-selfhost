#!/bin/sh
# Creates .env with fresh random secrets. Usage: ./setup.sh https://monitor.example.com
set -eu
cd "$(dirname "$0")"

if [ -f .env ]; then
    echo ".env already exists. Leaving it alone (its secrets are needed to read your data)."
    exit 0
fi

APP_URL="${1:-http://localhost}"
APP_URL="${APP_URL%/}"
case "$APP_URL" in
    https://*) SITE_ADDRESS="${APP_URL#https://}" ;;
    http://*)  SITE_ADDRESS=":80" ;;
    *) echo "The address must start with http:// or https://"; exit 1 ;;
esac

secret() { openssl rand -hex 32; }

umask 077
cat > .env <<EOF
APP_URL=$APP_URL
SITE_ADDRESS=$SITE_ADDRESS
DB_PASSWORD=$(secret)
DB_ROOT_PASSWORD=$(secret)
JWT_SECRET=$(secret)
KEY_ENC_SECRET=$(secret)
ALLOW_SIGNUPS=false
# Optional email (alerts and verification). Leave SMTP_HOST empty to turn email off.
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASSWORD=
MAIL_FROM=
EOF
echo "Created .env for $APP_URL"
echo "Next: docker compose up -d --build, then open $APP_URL/register"
echo "The first account you create is the admin."
