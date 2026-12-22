# Instagram Keyword Bot

An n8n workflow that answers Instagram comments containing a keyword (for example `AUTOMATE`) with a public reply and one private DM, using the official Meta Graph API webhooks.

## Quick import

1. Download [`workflow.json`](https://raw.githubusercontent.com/Alikousha/n8n-automations/main/instagram-keyword-bot/workflow.json) (right-click → *Save link as*).
2. n8n → **Workflows → Import from file** → select it.
3. Connect credentials: HTTP Bearer Auth (Instagram access token).
4. Search the workflow for these placeholders and replace them: `CHANGE_ME_VERIFY_TOKEN`, `YOUR_IG_ACCOUNT_ID`, `YOUR_NAME`, `YOUR_WEBHOOK_PATH`.

Then follow [Setup](#setup) for the service-side steps and a test plan.

## Problem and result

When a Reel asks viewers to comment a keyword to receive a resource, every comment needs a manual reply and a DM. With many comments this takes hours, and slow answers lose interest.

This bot:

- **Receives comment events** through a Meta webhook (with the GET verification handshake).
- **Matches 14 keywords** plus aliases and plurals, and recognises fuzzy spellings of the main keyword (case, accents, stretched letters, leetspeak, typos via Levenshtein distance, German).
- **Ignores** the account's own comments and its own replies, so it never loops.
- **Deduplicates** per user and keyword: one DM per person and resource.
- **Replies publicly**, waits a few seconds, then **sends one private reply DM** (Meta's comment-to-DM mechanism) with plain, link-free text.

Result: every keyword comment gets a reply and a DM within seconds, 24/7, without manual work and within Meta's messaging rules.

## Architecture

```mermaid
flowchart LR
    IG[Instagram comment] --> M[Meta webhook]
    M -->|GET verify| V[Webhook Verify] --> CV[Check verify token] --> RC[Return challenge]
    M -->|POST event| E[Webhook Events]
    E --> K[Match keyword in code<br/>aliases, fuzzy match,<br/>self-filter, dedupe]
    K --> PR[Graph API: public reply]
    PR --> W[Wait 4 s]
    W --> DM[Graph API: private reply DM]
```

## Tech

| Area | Used |
|---|---|
| Orchestration | n8n (self-hosted), Webhook, Code, HTTP Request, Wait nodes |
| API | Meta Graph API (Instagram comments webhooks, comment replies, private replies) |
| Logic | JavaScript: normalisation, alias map, Levenshtein fuzzy matching, static-data deduplication |
| Infrastructure | Linux VPS, Docker Compose, Caddy (public `/webhook/*`) |

## Setup

1. **Meta app:** create an app with Instagram API access and the permissions for comments and messages; connect your Instagram professional account.
2. **Import** `workflow.json` into n8n.
3. **Credential:** create an *HTTP Bearer Auth* credential with your access token and select it in *Public Reply* and *Send DM*.
4. **Code nodes:** in *Check Verify Token* set `VERIFY_TOKEN`; in *Match Keyword* set `OWN_IG_ID`, the keywords (`GIFTS`) and the DM text.
5. **Webhook paths:** replace `YOUR_WEBHOOK_PATH` in both webhook nodes with your own path.
6. **Activate** the workflow, then register `https://YOUR_N8N_DOMAIN/webhook/YOUR_WEBHOOK_PATH/instagram` as the callback URL in the Meta app (same verify token) and subscribe to the `comments` field.
7. Test with a comment from a second account (not from an account linked to the page).

## Tests

The Code nodes live in [`src/`](src/) and are built into `workflow.json` by `python3 src/build.py`. Eight unit tests run them with a small mock of the n8n Code node (also in CI): keywords, aliases, typos, loop protection, one DM per person and the webhook verification.

```bash
node --test instagram-keyword-bot/src/keyword.test.js
```

## Screenshots

![n8n workflow canvas](docs/workflow.svg)

*Diagram generated from `workflow.json`. Gold = triggers, purple = AI, blue = logic/code, green = integrations.*

---

## Deutsch

Der **Instagram Keyword Bot** reagiert auf Kommentare mit einem Stichwort (z. B. `AUTOMATE`): öffentliche Antwort und eine private Nachricht über die offizielle Meta Graph API. Stichwörter werden auch bei Tippfehlern, Akzenten oder auf Deutsch erkannt; jede Person erhält pro Stichwort nur eine Nachricht.
**Technik:** n8n, Meta Graph API (Webhooks), JavaScript (Fuzzy Matching, Deduplizierung), Docker, Caddy.
