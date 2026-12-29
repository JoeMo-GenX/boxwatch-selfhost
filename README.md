# BoxWatch (self-hosted)

Server monitoring you run on your own machine: CPU, memory, disk and network, uptime and certificate
checks, cron job checks, alerts, TV dashboards and public status pages.

![Dashboard](docs/screenshots/overview.png)

Prefer not to run it yourself? The hosted version is at [boxwatch.app](https://boxwatch.app). If you want to see
other apps we have built, please check out [kovertstudio.com](https://kovertstudio.com).

## iPhone and iPad app

[**BoxWatch on the App Store**](https://apps.apple.com/us/app/boxwatch-server-monitor/id6784485506) is a free
companion app that you can use with your own self-hosted server or with [boxwatch.app](https://boxwatch.app).
Connecting to your own server needs version 1.1 or later and an `https://` address. See the
[setup steps](docs/GUIDE.md#the-iphone-app).

## What you need

- A Linux server with Docker and the Compose plugin
- 2 GB of RAM and 5 GB of free disk are a comfortable start
- A domain name if you want HTTPS (a plain IP address works on a private network)

## Quick start

```bash
git clone https://github.com/JoeMo-GenX/boxwatch-selfhost.git boxwatch && cd boxwatch
./setup.sh https://monitor.example.com   # or ./setup.sh http://192.168.1.10
docker compose up -d --build
```

Open `/register` and create your account straight away. The first account is the admin.

**The [how-to guide](docs/GUIDE.md) covers setup, adding servers, alerts, checks, backups and troubleshooting.**

## Screenshots

| | |
|---|---|
| ![Servers](docs/screenshots/servers.png) | ![Server detail](docs/screenshots/server-detail.png) |
| ![TV dashboard](docs/screenshots/tv-dashboard.png) | ![Status page](docs/screenshots/status-page.png) |

Screenshots show made-up demo data.

## License

[PolyForm Noncommercial 1.0.0](LICENSE.md). Free for personal and other noncommercial use.
You may not sell it or offer it as a commercial service. The BoxWatch name and logo are not licensed.
