# Installing SymptomMatch on an Android phone

> **Public option first:** the app is now published at <https://khyyitt-pixel.github.io/symptommatch/>. That address is HTTPS, so Chrome on Android offers **Install app** from it directly and the steps below are only needed if you want the demo kept off the public internet.

SymptomMatch is a Progressive Web App. Chrome only offers a **real install** — a home-screen icon that opens full screen and works offline — when the page is served over **HTTPS**. A plain `http://` address on the home Wi-Fi is not enough: Chrome only makes a bookmark shortcut there, with no offline copy.

The simplest free route that stays private is **Tailscale Serve**: a personal VPN that gives this one folder an HTTPS address only your own devices can open. Nothing is published to the internet.

Checked against Tailscale's own documentation on 15 December 2026:

- Personal plan is **free** (`$0`, "free forever"), up to 6 users, unlimited user devices — <https://tailscale.com/pricing>
- Serve shares a local service **within your Tailscale network**; the public option is Funnel, which this guide does not use — <https://tailscale.com/kb/1312/serve>
- Serve needs HTTPS certificates enabled for the network (the command offers to do it) — <https://tailscale.com/kb/1242/tailscale-serve>
- Windows client: `.exe` installer, Windows 10 or later — <https://tailscale.com/kb/1022/install-windows>
- Android client: <https://play.google.com/store/apps/details?id=com.tailscale.ipn>

## What you do (once, about 10 minutes)

On the laptop:

1. Install Tailscale for Windows and sign in (Google, GitHub, Microsoft or Apple account).
2. Start the demo server in the `app` folder:
   `python -m http.server 8137 --bind 127.0.0.1`
3. In a second terminal window, run:
   `tailscale serve --bg 8137`
   The first run may ask you to enable HTTPS certificates: open the link it prints, sign in, allow. It then prints a line like
   `https://<your-laptop>.<your-tailnet>.ts.net/`
4. Copy that `https://…ts.net` address.

On the phone:

5. Install Tailscale from Google Play and sign in with the **same** account.
6. Turn Tailscale on (the VPN key in the notification shade).
7. Open the `https://…ts.net` address in Chrome, then menu (three dots) → **Install app** (some versions say "Add to Home screen" → Install).
8. Open the new icon once, while the laptop is still serving.

## After that

- The icon opens full screen like an app, with no address bar.
- It **works offline**: the first load stores the page and the model file on the phone. Airplane mode, laptop off — it still opens and still scores.
- If the code changes, serve it once more and open the icon; the phone picks up the new version, then works offline again.

## Caveats worth knowing

- Tailscale uses Android's single VPN slot. It cannot run at the same time as another VPN app.
- Enabling HTTPS certificates publishes the machine name in a public certificate log (Certificate Transparency). Tailscale lets you pick a random network name; keep the machine name boring ("laptop").
- The `https://…ts.net` address only resolves while Tailscale is on. With it off, the installed app still opens from its offline copy.
- This is still a web app installed by Chrome, **not** an app from Google Play. Nothing here is published for anyone else.

## Turning it off

```
tailscale serve reset     # stop sharing the folder
tailscale serve status    # check what is being shared
```
