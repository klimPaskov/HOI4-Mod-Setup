# Free assistant relay

HOI4 Agentic Setup's default setup assistant needs no account. The app sends one
structured chat request to this Cloudflare Worker, and the Worker asks free
models for the answer. Provider keys are Worker secrets and never reach the
app, the web page, or this repository.

The Worker accepts only what the app's core builds: a model ID, one
to four system or user messages, and an optional JSON Schema response format.
Requests are size-bounded, limited to six a minute per address, and browser
requests must come from `https://hoi4factory.app`, `https://www.hoi4factory.app`, or
`https://hoopsmc.github.io` (before the account was renamed: `https://hoops-mccann-dev.github.io`). The desktop app sends no `Origin` header and is
subject to the same limits.

## How an answer is made

- **A short question.** The app's setup request repeats its schema and rules in
  about 15,000 characters. `compact.mjs` sends the model about a fifth of that and asks
  only for what the model has to decide. The relay writes the fixed parts of the
  answer itself. The app then checks the finished answer with its own rules.
- **No long thinking.** Every route switches a model's thinking off or to its lowest level.
- **Several models.** `ROUTES` in `wrangler.toml` lists them in order. When one has
  not answered after its number of seconds, or as soon as it fails, the next is asked as
  well. The list is in order of quality: a later model's answer waits up to 30 seconds for an
  earlier one that is still at work (`routes.mjs`).

- **A public list.** `GET /v1/models` names the models in order, with their host and whether each is
  ready, busy or used up. It asks no model. The apps offer it as a choice, and a chosen model is asked first.
  For a new model add its line in `models.mjs`, its place in `ROUTES` and deploy.
- **Never a cost.** `meter.mjs` counts what Workers AI uses and stops at 9,000 of its 10,000 free
  neurons a day. OpenRouter routes must end in `:free` and are sent with a maximum price of zero.
- **Fair shares.** One address may ask 10 times an hour and 20 times a day. Only a hash of it is kept, until
  the day ends.
- **Tests leave the day to visitors.** Every test and walk through the app uses `recorded.mjs`: the real relay code with a
  recorded answer, also as a local server (`node relay/recorded.mjs 8790`). Only a question about the models themselves
  needs a live request. It carries the header `x-free-assistant-test: 1`, and the relay refuses such requests above 900
  neurons a day. A trial with `wrangler dev` counts for itself but uses the same account, so it sends the header too, and
  there is one such trial a day at most.
- **A daily check.** The **Free assistant models** workflow asks every model once a day and fails when one is
  gone or no longer free, when the relay's own OpenRouter key has spent anything or lost its spending limit of 0, or when
  the account's credit falls below one dollar. Below zero OpenRouter may refuse free models too.

| Provider | Free allowance, shared by all users | Prompts |
|---|---|---|
| Cloudflare Workers AI (the Worker's own binding, no key) | 10,000 neurons a day | not stored, not used for training |
| OpenRouter free models (`OPENROUTER_API_KEY`) | 20 requests a minute, 1,000 a day (50 for an account that never bought 10 credits) | never used for training: every request demands it (`data_collection: deny`). Google keeps them up to 55 days, Decart does not keep them |

## Deploy (one command)

From a clone, with the [GitHub CLI](https://cli.github.com) signed in as a repository admin:

```bash
node scripts/setup_free_assistant.mjs
```

Paste an [OpenRouter key](https://openrouter.ai/settings/keys) and a
[Cloudflare API token](https://dash.cloudflare.com/profile/api-tokens) (**Create Token**, then the
**Edit Cloudflare Workers** template). The script validates both, finds the Cloudflare account,
stores the three secrets in the `free-assistant` environment, runs the deploy workflow, tests the
relay with one real request, and opens a pull request that sets `endpoint`. `--check` only checks the
computer. The steps below are what it automates.

## Deploy (by hand)

1. Create a Cloudflare API token with the **Edit Cloudflare Workers** template.
2. In this repository's settings, create an environment named
   `free-assistant` and add three secrets: `CLOUDFLARE_API_TOKEN`,
   `CLOUDFLARE_ACCOUNT_ID`, and `OPENROUTER_API_KEY`.
3. Run the **Deploy free assistant relay** workflow from the Actions tab.
4. Copy the `workers.dev` address from the deploy step and set `endpoint` in
   `src/free-assistant.json` to that address followed by
   `/v1/chat/completions`. The desktop app, the web edition, and the web
   page's Content Security Policy read it from there.

To rotate the key, update the environment secret and run the workflow again.
To change which models answer, edit `ROUTES` in `wrangler.toml` and run the workflow
again. `MODEL` is only the ID that installed apps send, and it must stay the same
as `model` in `src/free-assistant.json`. A test keeps them in step.

## Test

```bash
pnpm test:relay
```
