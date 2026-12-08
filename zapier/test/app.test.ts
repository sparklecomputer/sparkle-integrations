import assert from "node:assert/strict";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, test } from "node:test";
import { type BeforeRequestMiddleware, createAppTester } from "zapier-platform-core";
import authentication from "../dist/authentication.js";
import App from "../dist/index.js";
import {
  getMomentChoices,
  perform,
  performList,
  performSubscribe,
  performUnsubscribe,
} from "../dist/triggers/moment-detected.js";
import sample from "../dist/triggers/sample.js";

interface Call {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  body: unknown;
}

let server: Server;
let calls: Call[] = [];
let answers: Record<string, [status: number, body?: object]> = {};

before(async () => {
  server = createServer((req, res) => {
    let text = "";
    req.on("data", (chunk) => (text += chunk));
    req.on("end", () => {
      const { method = "", url = "", headers } = req;
      calls.push({ method, url, headers, body: text ? JSON.parse(text) : undefined });
      const [status, body] = answers[`${method} ${url.replace("/public/v1", "")}`] ?? [500];
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(body && JSON.stringify(body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
});

after(() => server.close());

beforeEach(() => {
  calls = [];
  answers = {};
});

const toFakeServer: BeforeRequestMiddleware = (request) => {
  const { port } = server.address() as AddressInfo;
  request.url = request.url?.replace("https://api.sparkle.ai", `http://127.0.0.1:${port}`);
  return request;
};

const run = createAppTester({
  ...App,
  beforeRequest: [App.beforeRequest ?? [], toFakeServer].flat(),
});
const authData = { apiKey: "spk_test_abc" };
const inputData = { moment_kinds: ["decision", "pricing_objection"] };
const lastPage = { has_next_page: false, end_cursor: null };

test("connecting checks the key and names the organization", async () => {
  answers = {
    "GET /me": [200, { type: "api_key" }],
    "GET /organizations": [200, { items: [{ name: "Northwind" }], page_info: lastPage }],
  };
  const label = await run(authentication.test, { authData });
  assert.deepEqual(label, { organization: "Northwind", calls: "test calls" });
  assert.equal(calls[0]?.headers["x-api-key"], "spk_test_abc");
});

test("connecting refuses a revoked key and a personal access token", async () => {
  answers = { "GET /me": [401, { code: "unauthorized" }] };
  await assert.rejects(run(authentication.test, { authData }), /did not accept this API key/);
  answers = { "GET /me": [200, { type: "personal_access_token" }] };
  await assert.rejects(run(authentication.test, { authData }), /Use an API key instead/);
});

test("turning on creates a destination", async () => {
  answers = { "POST /destinations": [201, { id: "whs_1", name: "Zapier" }] };
  const subscribeData = await run(performSubscribe, {
    authData,
    inputData: { ...inputData, min_confidence: 0.9 },
    targetUrl: "https://hooks.zapier.com/1234/abcd",
  });
  assert.deepEqual(subscribeData, { id: "whs_1" });
  assert.deepEqual(calls[0]?.body, {
    preset: "zapier",
    name: "Zapier: decision, pricing_objection",
    url: "https://hooks.zapier.com/1234/abcd",
    moment_kinds: ["decision", "pricing_objection"],
    min_confidence: 0.9,
    include_imports: false,
  });
  assert.match(String(calls[0]?.headers["idempotency-key"]), /^[0-9a-f-]{36}$/);
});

test("a full plan and an unknown moment show Sparkle's own message", async () => {
  const bundle = { authData, inputData, targetUrl: "https://hooks.zapier.com/1" };
  const detail =
    "The Free plan includes 3 destinations, and this organization has 3, webhooks included.";
  answers = { "POST /destinations": [403, { code: "limit.webhook_endpoints", detail }] };
  await assert.rejects(
    run(performSubscribe, bundle),
    /has 3, webhooks included\. Each Zap .* Delete one in Sparkle or upgrade your plan/
  );

  const message = '"pricing_objection" is not a moment in this organization';
  answers = { "POST /destinations": [400, { detail: "Validation failed", errors: [{ message }] }] };
  await assert.rejects(run(performSubscribe, bundle), /is not a moment in this organization/);
});

test("turning off deletes the destination, or finds it already gone", async () => {
  const bundle = { authData, inputData, subscribeData: { id: "whs_1" } };
  answers = { "DELETE /destinations/whs_1": [204] };
  await run(performUnsubscribe, bundle);
  answers = { "DELETE /destinations/whs_1": [404, { code: "not_found" }] };
  await run(performUnsubscribe, bundle);
  assert.equal(calls.length, 2);
  answers = { "DELETE /destinations/whs_1": [503] };
  await assert.rejects(run(performUnsubscribe, bundle), /try again/);
});

test("a confidence typed as a percentage is refused before calling Sparkle", async () => {
  await assert.rejects(
    run(performSubscribe, { authData, inputData: { ...inputData, min_confidence: 80 } }),
    /For 80%, enter 0\.8/
  );
  assert.equal(calls.length, 0);
});

test("the trigger passes on the event, and ignores anything that isn't a moment", async () => {
  const ping = { id: "evt_1", type: "webhook.ping" };
  const querystring = {};
  assert.deepEqual(await run(perform, { cleanedRequest: { ...sample, querystring } }), [sample]);
  assert.deepEqual(await run(perform, { cleanedRequest: { ...ping, querystring } }), []);
});

function conversation(id: string, origin: string, kind: string) {
  return {
    id,
    organization_id: "org_1",
    origin,
    title: "Renewal",
    metadata: { lead_id: "lead_1" },
    environment: "test",
    moments_by_kind: { [kind]: 1 },
  };
}

test("testing the trigger shows the newest matching moments in the event's shape", async () => {
  const { conversation: _, ...moment } = sample.data;
  answers = {
    "GET /conversations?limit=100": [
      200,
      {
        items: [
          conversation("cnv_import", "import", "decision"),
          conversation("cnv_other", "api", "reference"),
          conversation("cnv_match", "api", "decision"),
        ],
        page_info: lastPage,
      },
    ],
    "GET /conversations/cnv_match/moments?limit=100": [
      200,
      {
        items: [moment, { ...moment, id: "mom_2" }, { ...moment, confidence: 0.2 }],
        page_info: lastPage,
      },
    ],
  };
  const events = await run(performList, {
    authData,
    inputData: { ...inputData, min_confidence: 0.5 },
  });
  assert.deepEqual(
    events.map(({ data }) => data.id),
    ["mom_2", moment.id]
  );
  assert.deepEqual(events[1], {
    ...sample,
    created_at: moment.created_at,
    id: "evt_2kd7qa1c5e9g3j7l0npw",
    data: {
      ...moment,
      conversation: {
        title: "Renewal",
        metadata: { lead_id: "lead_1" },
        url: "https://app.sparkle.ai/conversations/cnv_match?organization=org_1",
      },
    },
  });
});

test("testing the trigger before any call shows the sample", async () => {
  answers = { "GET /conversations?limit=100": [200, { items: [], page_info: lastPage }] };
  assert.deepEqual(await run(performList, { authData, inputData }), [sample]);
});

test("the pick list reads every page of the organization's moments", async () => {
  const firstPage = { has_next_page: true, end_cursor: "c1" };
  const a = { name: "a", label: "a", status: "live" };
  const b = { name: "b", label: "b", status: "draft" };
  answers = {
    "GET /moments?limit=100": [200, { items: [a], page_info: firstPage }],
    "GET /moments?limit=100&cursor=c1": [200, { items: [b], page_info: lastPage }],
  };
  // Wrapped, because the tester can't run a function it finds inside an array.
  const { results } = await run((z) => getMomentChoices(z), { authData });
  assert.equal(results.length, 12);
  assert.deepEqual(results.slice(0, 2), [
    { id: "a", label: "a" },
    { id: "b", label: "b (draft, not sending yet)" },
  ]);
});
