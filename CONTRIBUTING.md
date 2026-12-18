# Contributing

Thanks for helping improve these workflows. Bug reports, questions and workflow ideas are welcome via [issues](https://github.com/Alikousha/n8n-automations/issues/new/choose).

## Pull requests

1. Fork the repo and create a branch from `main`.
2. Change one workflow per pull request. Export it from n8n (**⋯ → Download**) and replace that folder's `workflow.json`.
3. Sanitize before committing: no credential IDs, API keys, tokens, real webhook URLs, server domains or IPs, Sheet/Drive IDs, chat IDs or personal data. Use placeholders such as `YOUR_N8N_DOMAIN`, `PASTE_SHEET_ID`, `CHANGE_ME_SECRET`, and fictional data (`example.com`, `+49 000 0000000`).
4. Run the validator. It must pass, and CI runs it again on your PR:

   ```bash
   python3 scripts/validate_workflows.py
   ```

5. Redraw the diagram (CI checks that every workflow folder has `docs/workflow.svg`):

   ```bash
   python3 scripts/render_diagram.py <folder>
   ```

6. Update the folder's README if the behaviour or setup changes.

## Design rule

Use AI only where it is needed, and let deterministic code check everything the AI produces (sums, dates, booking rules, claims). Pull requests that move a check from code into a prompt will not be merged.

## License

By contributing, you agree that your contribution is licensed under the [MIT License](LICENSE). The `instagram-ai-community-manager/` showcase is not open source and does not accept contributions.
