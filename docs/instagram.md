# Instagram ↔ Map of Scenes

Bidirectional bridge between [@mapofscenes](https://www.instagram.com/mapofscenes/) and the site.

## Visitor share (no Instagram login on the site)

Location panel and detail pages include **Share** actions that copy a caption + canonical `/locations/{id}` link. Captions mention `@mapofscenes` so visitors can tag the brand and the place in the Instagram app.

## Profile

- Creator account, category **Local & travel website**
- Bio link: `https://mapofscenes.com`
- Do **not** follow other accounts from `@mapofscenes`

## Admin Content Publishing

Uses **Instagram API with Instagram Login**.

1. Create a Meta app → add the Instagram product.
2. Permissions: `instagram_business_basic`, `instagram_business_content_publish`.
3. Valid OAuth redirect URI:

   `{NEXT_PUBLIC_APP_URL}/api/admin/instagram/callback`

4. Dokploy / env:

```bash
NEXT_PUBLIC_INSTAGRAM_URL=https://www.instagram.com/mapofscenes/
INSTAGRAM_APP_ID=...
INSTAGRAM_APP_SECRET=...
NEXT_PUBLIC_INSTAGRAM_APP_ID=...
```

5. Open `/admin` → **Connect Instagram**, or paste a long-lived token from the Meta App Dashboard (**Paste dashboard token**).
6. Publish a published location by id. Optional Facebook Place Page ID geotags the post.
7. Or click **Publish showcase seed pack** to post the six flagship locations (Hobbiton, Glenfinnan, Skellig Michael, Dubrovnik, Plaza de España, Alnwick).

Tokens are stored in `data/instagram-auth.json` (gitignored). Refresh from Admin before expiry (~60 days).

Local seed assets (for captions / offline prep) live under [`public/ig-seed/`](../public/ig-seed/) including `captions.json`. Meta publishing uses each location’s live `imageUrl`.

### Profile notes (desktop limits)

- Instagram desktop no longer edits bio website links — set `https://mapofscenes.com` as a profile link in the **Instagram mobile app** (Edit profile → Links).
- Avatar: upload `public/brand/mapofscenes-ig-avatar.png` from mobile or desktop photo picker.
- Keep **Following = 0** (do not follow accounts).

## Caption template

```text
📍 {name} — filmed in {title}
{country}

Explore on Map of Scenes:
https://mapofscenes.com/locations/{id}

@mapofscenes #MapOfScenes #FilmLocations
```
