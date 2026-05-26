# Local infra

Docker Compose stack for local development.

| Service    | Port  | Notes                                |
| ---------- | ----- | ------------------------------------ |
| Postgres   | 5432  | PostGIS-enabled, for geo queries     |
| Redis      | 6379  | Cache, queues, locks                 |
| OpenSearch | 9200  | Discovery/search                     |
| Mailpit    | 8025  | Local SMTP catcher (UI on :8025)     |

## Usage

```bash
# from repo root
pnpm infra:up      # start
pnpm infra:logs    # tail
pnpm infra:down    # stop (keeps volumes)
```

To wipe volumes:

```bash
docker compose -f infra/docker/docker-compose.yml down -v
```
