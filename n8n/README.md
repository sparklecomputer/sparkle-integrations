# n8n node for Sparkle

Start an [n8n](https://n8n.io) workflow the moment something happens in a call: a decision, a
request, a question nobody could answer, or a moment you define yourself.

[Sparkle](https://www.sparkle.ai) reads your calls as they happen and picks out those moments. This
node brings each one into n8n, so you can post it to Slack, add it to your CRM or open a ticket.

[Installation](#installation) · [Credentials](#credentials) · [Usage](#usage) ·
[Example workflow](#example-workflow) · [Troubleshooting](#troubleshooting)

## Installation

This node isn't published, so you add it to a self-hosted n8n from source. n8n Cloud can't load it;
there, use a [destination](https://docs.sparkle.ai/docs/guides/destinations) instead.

```bash
cd n8n
npm ci
npm run build
npm link
mkdir -p ~/.n8n/custom && cd ~/.n8n/custom
npm link @sparklecomputer/n8n-nodes-sparkle
```

Restart n8n, and **Sparkle Trigger** is in the node list.

Your n8n needs a public address that starts with `https://`, so Sparkle can reach it.

## Credentials

1. In Sparkle, open [Settings > API keys](https://app.sparkle.ai/settings/api-keys) and create a key
   with the editor role.
2. In n8n, create a **Sparkle API** credential and paste the key. n8n checks it when you save.

The key decides which calls you get. A test key (`spk_test_…`) sends moments from test calls, and a
live key (`spk_live_…`) from live ones.

## Usage

Add the **Sparkle Trigger** node and choose the moments that should start the workflow. Your own
moments are at the top of the list.

| Option | What it does |
| --- | --- |
| Minimum Confidence | How sure Sparkle has to be, from 0 to 1. A higher number starts the workflow less often, with fewer mistakes. |
| Include Imported Calls | Also starts the workflow for past calls you import into Sparkle. Off unless you add it, because one import can start it many times. |

To try it, choose **Listen for test event** in n8n, then say something in the Sparkle
[Playground](https://app.sparkle.ai) that matches a moment you chose. Use a test key for this.

Publishing the workflow adds a destination in Sparkle, and unpublishing removes it. Each one counts
toward the webhooks and destinations your Sparkle plan allows, and so does listening for a test
event, until it ends.

### What you get

Each moment arrives as one item:

```json
{
  "id": "evt_2kd7qa3f8h1k4m6p9rtw",
  "object": "event",
  "type": "moment.detected",
  "livemode": false,
  "created_at": "2026-12-03T15:21:27Z",
  "data": {
    "id": "mom_2kd7qa1c5e9g3j7l0npw",
    "object": "moment",
    "conversation_id": "cnv_2kd7q1v9x4m8r2t6b3ny",
    "kind": "decision",
    "title": "Dana · Go with the two-year term",
    "text": "Okay, let's go with the two-year term at the current price.",
    "speaker": { "key": "dana", "name": "Dana" },
    "at": 1284.6,
    "confidence": 0.94,
    "turn_ids": ["t_301"],
    "settled_ms": 5000,
    "classifier": "typesafe",
    "definition": null,
    "created_at": "2026-12-03T15:21:27.112394Z",
    "conversation": {
      "title": "Renewal call with Northwind",
      "metadata": { "lead_id": "lead_4821", "account": "Northwind" },
      "url": "https://app.sparkle.ai/conversations/cnv_2kd7q1v9x4m8r2t6b3ny?organization=org_2kd7p8w3z6c9f1h4k7ms"
    }
  }
}
```

`data.text` is what was said, and `data.title` a short summary, which can be empty.
`data.conversation.metadata` is whatever you sent Sparkle with the call, such as a lead's ID.
`data.conversation.url` opens the call in Sparkle, for people signed in to your organization.

Sparkle sends a moment again when your n8n doesn't answer, for about a day. If the first one did arrive,
the node ignores the repeat. To run the workflow again for a moment, replay it from Sparkle.

## Example workflow

[`examples/moments-to-slack.json`](examples/moments-to-slack.json) posts decisions and requests to a
Slack channel, each with a link to the call. Copy the file's contents and paste them into an empty n8n workflow. A sample moment is
pinned to the trigger, so you can test the Slack step before your first call.

## Troubleshooting

| Message | What to do |
| --- | --- |
| The Free plan includes 3 destinations… | Delete one you no longer use in Sparkle, or upgrade your plan, then publish the workflow again. |
| Sparkle did not accept this API key | The key was revoked or expired. Create a new one and update the credential. |
| Sparkle can only send moments to an n8n address that starts with https:// | Give your n8n a public https address and set it as `WEBHOOK_URL`. |

## Compatibility

Built for n8n 3.

## Resources

- [Sparkle docs](https://docs.sparkle.ai)
- [The moments Sparkle finds](https://docs.sparkle.ai/docs/concepts/moments)
- [n8n community nodes](https://docs.n8n.io/integrations/#community-nodes)

## License

[MIT](LICENSE)
