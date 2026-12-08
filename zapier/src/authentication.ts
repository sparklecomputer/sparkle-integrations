import type { Authentication, Bundle, ZObject } from "zapier-platform-core";
import { getMe, getOrganizationName } from "./api.js";

async function test(z: ZObject, bundle: Bundle) {
  const me = await getMe(z);
  if (me.type !== "api_key") {
    throw new z.errors.Error(
      "This is a personal access token. Use an API key instead: it starts with spk_test_ or spk_live_."
    );
  }
  return {
    organization: (await getOrganizationName(z)) ?? "Organization",
    calls: bundle.authData.apiKey?.startsWith("spk_live_") ? "live calls" : "test calls",
  };
}

export default {
  type: "custom",
  fields: [
    {
      key: "apiKey",
      label: "API key",
      type: "password",
      required: true,
      helpText:
        "Create a key with the editor role in Sparkle under [Settings > API keys](https://app.sparkle.ai/settings/api-keys). A test key sends moments from test calls only, and a live key from live calls only.",
    },
  ],
  test,
  connectionLabel: "{{organization}} ({{calls}})",
} satisfies Authentication;
