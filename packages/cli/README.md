# @duang-ai/cli

The `duang` command: find, inspect and call outside data services for your team, from a terminal, a script or an agent. It does what duang's MCP tools do.

Requires Node.js 20 or later.

```sh
npm install -g @duang-ai/cli
duang login
```

Or without installing: `npx @duang-ai/cli login`.

## Use

```sh
duang discover                                  # the topics, and under each the data, data providers and apps
duang discover seo                              # one topic: its capabilities, data providers and apps
duang inspect people.email.find                 # what a capability needs and returns, its price, and a command to run
duang inspect api.github.com/repos/{owner}/{repo}/issues -X POST
duang accounts list                             # external accounts connected to this team
duang accounts connect linear                   # open a browser link and wait until the account is connected
duang call people.email.find \
  --input '{"full_name":"Jane Doe","domain":"reddit.com"}' \
  --idempotency-key lead-17 --dry-run           # validate input, routing, account access, and max cost without executing
duang call data-api.binance.vision/api/v3/klines -f symbol=BTCUSDT -f interval=1d -F limit=5
duang call 'https://api.hunter.io/v2/email-finder?domain=reddit.com&full_name=Jane+Doe'
duang call 'https://api.supabase.com/v1/projects' --account <account_id>
duang call amazon.product.get --provider bright-data -f asin=B073JYC4XM --no-wait
duang calls get <call_id> --wait
duang calls list --state failed --provider binance
duang call crypto.candles -f symbol=BTC -F limit=5 --raw | jq '.candles[0]'            # pipe raw payload without status headers
duang call crypto.candles -f symbol=BTC -F limit=5 -o candles.json                      # save large responses to a file
duang call crypto.candles -f symbol=BTC -F limit=5 --cursor <next_cursor>               # the next page of a capability
duang call 'https://api.example.com/v1/items' --jq .next_page | duang call --request -   # the next page of a URL call
eval "$(duang completion zsh)"                  # enable shell completion (bash, zsh, or fish)
```

A request to a provider's API is written as its documentation writes it, without a credential: duang adds the team's.

## Output and exit codes

On exit `0`, results go to `stdout` (sentences; one JSON object with `--json`; selected lines with `--jq <selector>`), whether or not `stdout` is a terminal, so `duang discover | grep hacker` works. A program that reads the result passes `--json`. On any non-zero exit, `stdout` stays empty and all errors go to `stderr` (sentences; one JSON object with `--json` or `--jq`). `duang manifest` prints every command, option, exit code and example for a program to read.

| Exit | Meaning                                                      |
| ---- | ------------------------------------------------------------ |
| 0    | Success, no result, or `--no-wait` pending                   |
| 2    | The command was used wrongly                                 |
| 3    | The input must be fixed                                      |
| 4    | A person has to act: sign in, connect an account, or approve |
| 5    | Trying again, or another provider, may work                  |
| 6    | Waiting ran out while the work goes on                       |
| 130  | Interrupted while waiting; the remote call continues         |
| 1    | Any other failure                                            |

## Signing in and servers

`duang login` signs this machine in as you, for one team, through your browser; `duang login --request` starts it without waiting, for an agent or a machine without a browser. `DUANG_API_KEY` uses a team key instead.

The command talks to the hosted duang, `https://api.duang.ai`, unless `--api-url` or `DUANG_API_URL` names another server, such as one you host yourself. Once `duang login --api-url <url>` has signed in to a server, later commands use it without being told, until you sign out of it or sign in to another. A key given in `DUANG_API_KEY` goes to the server named, or to the hosted duang, never to the one last signed in to.

## License

MIT
