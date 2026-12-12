# Media storage with Silo

Craft Management stores product photos in [PGSTY Silo](https://github.com/pgsty/silo), an S3-compatible object store.

## Local

```bash
docker compose up -d
```

- S3 API: http://localhost:9000
- Console: http://localhost:9001
- Local login: `siloadmin` / `siloadmin-local-dev`

Backend env:

```
SILO_ENDPOINT=http://localhost:9000
SILO_ACCESS_KEY=siloadmin
SILO_SECRET_KEY=siloadmin-local-dev
SILO_BUCKET=craft-media
SILO_PUBLIC_URL=http://localhost:9000
```

Upload from Quản lý sản phẩm. The API writes objects to Silo and returns a public URL.

## Production subdomains

Use two Cloudflare records on `thucongmyngheviet.com`:

| Host | Points to | Purpose |
| --- | --- | --- |
| `media.thucongmyngheviet.com` | droplet, proxied | Public image URLs |
| `silo.thucongmyngheviet.com` | droplet, proxied | Silo console |

Do not put the S3 API under a path like `/s3`. Silo signatures need the subdomain root.

Nginx: `deploy/nginx-media.conf`  
Compose: `deploy/docker-compose.silo.prod.yml`

Backend production env:

```
SILO_ENDPOINT=http://silo:9000
SILO_ACCESS_KEY=<root user>
SILO_SECRET_KEY=<strong password>
SILO_BUCKET=craft-media
SILO_PUBLIC_URL=https://media.thucongmyngheviet.com
```

Uploads go through `https://api.thucongmyngheviet.com/api/media`. Browsers only read images from the media subdomain.
