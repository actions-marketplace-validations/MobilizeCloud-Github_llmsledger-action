# llms.txt check (LLMs Ledger) · GitHub Action

Validates your **llms.txt** on every push or pull request with the [LLMs Ledger](https://llmsledger.com) validator, and fails the build when the file has errors.

```yaml
name: llms.txt
on: [push, pull_request]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: MobilizeCloud-Github/llmsledger-action@v1
        with:
          path: public/llms.txt     # or leave out to find it; or a live site: example.com
          min-score: 90             # optional
          # api-key: ${{ secrets.LLMSLEDGER_API_KEY }}   # optional, per-key limits
```

| Input | Default | |
|---|---|---|
| `path` | finds `llms.txt` in the root, `public/`, `static/`, `docs/`, `dist/` or `build/` | A file in the repo or a live site |
| `min-score` | none | Fail below this score |
| `warnings-as-errors` | `false` | Fail on warnings too |
| `api-key` | none | LLMs Ledger API key from a secret |

The file's text is sent to `llmsledger.com/validator.json` to be checked; nothing is stored. Needs Node on the runner (GitHub-hosted runners have it).

MIT licence · Mobilize Cloud LLC
