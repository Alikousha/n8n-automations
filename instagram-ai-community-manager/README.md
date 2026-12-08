# Instagram AI Community Manager (showcase)

> **Showcase only. Not open source.** This folder describes a production workflow I built and run for a client's Instagram account. The workflow file is **not published** and is **not covered by this repository's MIT license**. All rights reserved. If you want something similar for your account, contact me via [elaiguide.com](https://elaiguide.com).

An n8n workflow that runs the inbox and comments of an information account on Instagram: it answers DMs with an AI assistant that checks official sources first, replies to comments, sends keyword resources, and sends commenters a direct link to the exact guide section the post is about.

## Problem and result

The account posts guides and gets many comments and DMs with the same questions. Answering them by hand takes hours, and generic "link in bio" replies made people search for the right page themselves.

This bot:

- **Answers DMs with AI**, grounded in sources: before answering a rule or process question, it searches a whitelist of official websites and names the source. It keeps a short memory per person, splits long answers into several messages, and ends with a quick-reply menu.
- **Replies to public comments** in at most two sentences and invites people to DM. It skips spam, insults and emoji-only comments.
- **Keyword resources (ManyChat-style):** a keyword in a comment or DM triggers a fixed DM plus a short public reply. Matching ignores case, accents and local letters, and rules are ordered so longer keywords win over their prefixes.
- **Caption-aware deep links (new, Dec 2026):** when someone comments the guide keyword on *any* post, the bot reads that post's caption from the Graph API, scores it against a topic list (title + keywords per topic) and DMs a link to the matching section of the guide page. No match or no caption → it sends the guide overview. One keyword works on every post, with no per-post setup.
- **Follower gate:** AI answers and resources go to followers. Non-followers get a short message with an "I followed" button; after they tap it, the bot checks again and **continues with the original request** (the question they asked or the post they commented on). Non-followers cost no AI or search credits.
- **Guardrails in code and prompt:** never promises results, never quotes prices, never invents links. It says honestly that it is an automated system when someone asks (EU AI Act transparency).
- **Stays up under load:** retries on the send nodes. If the model is overloaded it sends a friendly "busy" message instead of silence, and a failed comment reply is skipped without failing the run.
- **Resilient to platform limits:** after Instagram limited links in DMs, link sending was switched off everywhere except the deep-link feature, and code strips URLs from AI answers as a safety net.
- **Cleans up after itself:** the lists of who got a free answer or a welcome message are pruned after 90 days.

## Architecture

```mermaid
flowchart LR
    M[Meta webhook<br/>comments + messages] --> P[Parse & Route<br/>code]
    P -->|keyword| F1{Follows?}
    F1 -->|yes| C[Get post caption<br/>Graph API] --> L[Pick guide link<br/>topic scoring in code] --> DM1[Send keyword DM<br/>+ public reply]
    F1 -->|no| G[Follow gate<br/>'I followed' button]
    G -->|tapped| F1
    P -->|DM question| F2{Follows?}
    F2 -->|yes| A[AI DM assistant<br/>Gemini + memory] --> T[Search official sources<br/>tool] --> A
    A --> S[Split long reply<br/>strip URLs] --> DM2[Send DM + menu]
    F2 -->|no| G
    P -->|comment| AC[AI comment assistant] --> R[Reply or skip]
```

![n8n workflow canvas](docs/workflow.svg)

*Diagram generated from the production workflow (32 nodes). Gold = triggers, purple = AI, blue = logic/code, green = integrations. Node settings, prompts and code are not published.*

## Tech

| Part | Used |
|---|---|
| Platform | n8n (self-hosted, Docker), Meta Graph API webhooks (Instagram Login) |
| AI | n8n AI Agent with Google Gemini, window memory per user, HTTP search tool over a whitelist of official sites |
| Logic | JavaScript Code nodes: routing, keyword normalisation, topic scoring, follow-state tracking, reply splitting |
| State | n8n workflow static data with 90-day cleanup |

## What this shows

- Turning a "comment for the link" habit into a system that works on every post without per-post setup.
- Keeping an LLM useful but bounded: retrieval from official sources, guardrails, deterministic routing and gates around it.
- Operating a bot on a live account: Meta app setup, platform restrictions and rate limits, overload handling, and changes shipped without downtime.

---

## Deutsch

**Nur Schaufenster, kein Open Source.** Der Workflow wird nicht veröffentlicht und fällt nicht unter die MIT-Lizenz dieses Repositorys. Alle Rechte vorbehalten.

Ein n8n-Workflow, der Postfach und Kommentare eines Info-Accounts auf Instagram betreut: KI-Antworten auf DMs mit Recherche auf offiziellen Websites, kurze Kommentar-Antworten, Keyword-DMs und **beitragsbezogene Deep Links**. Wer das Keyword unter einen beliebigen Beitrag schreibt, bekommt per DM den Link zum passenden Abschnitt des Ratgebers. Der Bot liest dazu die Beitragsbeschreibung über die Graph API und ordnet sie per Code einem Thema zu. KI-Antworten und Inhalte gibt es nur für Follower. Nach „Ich folge jetzt“ wird die ursprüngliche Anfrage fortgesetzt.
