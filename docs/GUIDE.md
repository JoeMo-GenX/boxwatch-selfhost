# BoxWatch how-to guide

1. [What you need](#what-you-need)
2. [Install BoxWatch](#install-boxwatch)
3. [Create the admin account](#create-the-admin-account)
4. [Add a server](#add-a-server)
5. [Alerts](#alerts)
6. [Uptime and cron checks](#uptime-and-cron-checks)
7. [Status pages, TV dashboards and data feeds](#status-pages-tv-dashboards-and-data-feeds)
8. [Users and admin](#users-and-admin)
9. [Settings reference](#settings-reference)
10. [Back up, restore and update](#back-up-restore-and-update)
11. [Troubleshooting](#troubleshooting)

Screenshots show made-up demo data.

## What you need

**The BoxWatch server** (runs the dashboard and stores the data)

| Need | Detail |
|---|---|
| System | Linux with Docker and the Docker Compose plugin |
| Tools | `git` and `openssl` |
| Memory | 2 GB recommended. It used about 650 MB idle in testing; building the images needs more |
| Disk | 5 GB free to start. The images take about 2 GB, and history grows with each server |
| Network | Ports 80 and 443 open (or another port you choose) |
| Domain | Only for HTTPS |
| Email | Optional: any SMTP account, for email alerts and sign-up verification |

**Each server you monitor**

| Need | Detail |
|---|---|
| System | Linux with `bash` |
| Tools | `curl` and `cron`. The installer adds `jq`, used by uptime checks |
| Access | root (use `sudo -i` first) |
| Network | Outbound access to your BoxWatch address. No inbound ports |

## Install BoxWatch

```bash
git clone https://github.com/JoeMo-GenX/boxwatch-selfhost.git boxwatch
cd boxwatch
./setup.sh https://monitor.example.com
docker compose up -d --build
```

`setup.sh` writes a `.env` file with random passwords and secrets. The address you give it is the one
your browser and your servers will use.

- **With a domain:** point its DNS at this server first and keep ports 80 and 443 open.
  The certificate is requested automatically.
- **On a private network:** use `./setup.sh http://192.168.1.10`. Passwords and keys are then sent
  unencrypted, so do not expose this to the internet.
- **Another port:** `./setup.sh http://192.168.1.10:8080`, then add `HTTP_PORT=8080` to `.env`.

The first build takes a few minutes. Check it with `docker compose ps`: all four services should be running.

## Create the admin account

Open `/register` on your address. **Do this immediately:** whoever registers first becomes the admin.
After that, sign-ups are closed.

![Create account](screenshots/register.png)

## Add a server

Go to **Settings** and copy the install command.

![Install command](screenshots/settings-install.png)

On the server you want to monitor, as root:

```bash
curl -sSL https://monitor.example.com/install.sh | BOXWATCH_KEY=your_key bash
```

The server appears under **Servers** by its hostname and reports about every minute. Use the same
command on every server. Give servers different hostnames, because the hostname identifies them.

![Server list](screenshots/servers.png)

Open a server to see its history, uptime and an estimate of when the disk will fill.

![Server detail](screenshots/server-detail.png)

To remove the agent:

```bash
curl -sSL https://monitor.example.com/uninstall.sh | bash
```

Then delete the server from its page in BoxWatch.

## Alerts

**Alerts** > **Add Alert Rule**: pick a server, then offline, CPU, memory or disk, and a threshold.

![Alerts](screenshots/alerts.png)

Alerts can be sent by:

- **Slack or Discord:** paste a webhook URL in **Settings** > **Integrations** and press **Test**.
- **Email:** fill in the SMTP settings (below).

Schedule a **maintenance window** on the same page to silence alerts during planned work.

## Uptime and cron checks

**Uptime** checks a website, port or TLS certificate. Your own servers do the checking, so choose one
or more of them as probes.

![Uptime checks](screenshots/uptime.png)

**Checks** watches scheduled jobs. Create a check, then call its ping URL when the job succeeds:

```bash
0 2 * * * /usr/local/bin/backup.sh && curl -fsS https://monitor.example.com/api/ping/YOUR-CHECK-ID
```

If the ping does not arrive on time, the check is marked as missed. Add `/start` or `/fail` to the URL
to report when a job begins or fails.

![Cron checks](screenshots/cron-checks.png)

## Status pages, TV dashboards and data feeds

**Status Pages** publishes a read-only page at `/status/your-name`. Anyone with the address can see it,
including the server names on it.

![Status page](screenshots/status-page.png)

**TV Dashboards** gives a full-screen view for a wall screen. The link includes its own key, so treat
it like a password.

![TV dashboard](screenshots/tv-dashboard.png)

**Endpoints** returns the metrics you choose as JSON, for scripts or other dashboards.

## Users and admin

The admin sees **Site Stats** and **Users**, and can delete users or give and remove the admin role.

![Users](screenshots/admin-users.png)

To let other people sign up, set `ALLOW_SIGNUPS=true` in `.env`, then run `docker compose up -d`.
Each user sees only their own servers.

Locked out? Run these on the BoxWatch server:

```bash
docker compose exec api node scripts/admin.js list
docker compose exec api node scripts/admin.js make-admin you@example.com
docker compose exec api node scripts/admin.js reset-password you@example.com
```

## Settings reference

All settings are in `.env`. Run `docker compose up -d` after changing any of them.

| Setting | Meaning |
|---|---|
| `APP_URL` | Address people and agents use |
| `SITE_ADDRESS` | `:80` for HTTP, or your domain name for HTTPS |
| `HTTP_PORT`, `HTTPS_PORT` | Ports on the host (default 80 and 443) |
| `ALLOW_SIGNUPS` | `true` lets others register (default `false`) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | Mail server. Leave the host empty to turn email off |
| `MAIL_FROM` | Sender address |
| `DB_PASSWORD`, `DB_ROOT_PASSWORD` | Database passwords. Do not change after the first start |
| `JWT_SECRET` | Signs logins. Changing it logs everyone out |
| `KEY_ENC_SECRET` | Protects stored account keys. Do not change it |

## Back up, restore and update

Back up the database, and keep a copy of `.env` somewhere safe:

```bash
docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysqldump -u root --single-transaction boxwatch' > boxwatch-backup.sql
```

Restore (this replaces the current data):

```bash
docker compose stop api
docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -u root boxwatch' < boxwatch-backup.sql
docker compose start api
```

Update (back up first):

```bash
git pull
docker compose up -d --build
```

## The iPhone app

The BoxWatch app (version 1.1 or later) can connect to your own server.

1. Your server must be reachable over `https://`. The app does not connect over plain `http://`.
2. In the web dashboard, open **Settings** and copy your API key.
3. In the app, tap **Use my own server**, enter your server address, paste the key and sign in.

Push notifications are sent from your server through Expo's push service, so it needs internet
access. No Apple developer keys are needed.

## Troubleshooting

| Problem | Try |
|---|---|
| Page does not load | `docker compose ps`, then `docker compose logs proxy web api` |
| "port is already allocated" | Another web server uses port 80. Set `HTTP_PORT` and include the port in `APP_URL` |
| No HTTPS certificate | Check DNS points here and ports 80 and 443 are open: `docker compose logs proxy` |
| "Sign-ups are closed" | Expected after the first account. See [Users and admin](#users-and-admin) |
| "Too many attempts" | Login and sign-up allow 5 tries per 15 minutes |
| Server never appears | On that server, run `/opt/boxwatch/agent.sh` as root and check `curl APP_URL/api/health` |
| Server shows offline | Check the cron service is running and `crontab -l` as root lists the agent |
| Agents stopped after a key change | Run the install command again with the new key |
