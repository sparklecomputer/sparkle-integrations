# Zapier app for Sparkle

Start a Zap the moment something happens in a call: a decision, a request, a question nobody could
answer, or a moment you define yourself. [Sparkle](https://www.sparkle.ai) reads your calls as they
happen and picks out those moments.

## Add it to your Zapier account

This app isn't listed in Zapier, so upload your own private copy:

```bash
npm ci
npx zapier-platform-cli login
npx zapier-platform-cli register "Sparkle"
npx zapier-platform-cli push
```

## Use it

1. In Zapier, add a trigger, choose **Sparkle**, then **Moment Detected**.
2. Connect Sparkle with an API key from [Settings > API keys](https://app.sparkle.ai/settings/api-keys).
   Give the key the editor role. A test key sends moments from test calls, and a live key from live
   ones.
3. Choose the moments that should start the Zap. Your own moments are at the top of the list.
4. Test the trigger. Zapier shows recent moments from your calls, or a made-up one if there are none.
5. Turn the Zap on.

| Field | What it does |
| --- | --- |
| Moments | What has to happen in a call to start the Zap. |
| Minimum confidence | How sure Sparkle has to be, from 0 to 1. A higher number starts the Zap less often, with fewer mistakes. |
| Include imported calls | Also starts the Zap for past calls you import into Sparkle. Off by default, because one import can start it many times. |

Turning a Zap on adds a destination in Sparkle, and turning it off removes it. Each one counts toward
the webhooks and destinations your Sparkle plan allows.

Sparkle sends a moment again when Zapier doesn't answer, so once in a while a Zap can run twice for the
same moment. **Event ID** is the same both times: use it in a later step if a repeat would matter.

## Develop

Needs Node.js 22.18 or later.

```bash
npm install
npm run type-check
npm test
npx zapier-platform-cli validate --without-style
```

The tests run the app against a fake Sparkle API on your machine.

## License

[MIT](LICENSE)
