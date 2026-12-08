# Sparkle integrations

[Sparkle](https://www.sparkle.ai) finds the moments that matter in your calls as they happen: a
decision, a request, or one you define yourself. These apps bring each moment into the tools you
already use.

They are templates: copy one, change it and run it as your own. Neither is listed in the n8n or Zapier
directories.

| Folder | What it does |
| --- | --- |
| [n8n](n8n) | Starts an n8n workflow when a moment happens |
| [zapier](zapier) | Starts a Zap when a moment happens |

To send moments to Slack or any other tool, use
[destinations](https://docs.sparkle.ai/docs/guides/destinations). To build with code, start from the
[SDKs](https://docs.sparkle.ai/docs/sdks).

## Develop

Each folder is its own package, with its own dependencies and README. Run commands inside it:

```bash
cd n8n
npm ci
npm test
```

## License

[MIT](LICENSE)
