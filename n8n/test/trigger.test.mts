import assert from 'node:assert/strict';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, test } from 'node:test';
import type {
	IDataObject,
	IHookFunctions,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	IWebhookFunctions,
} from 'n8n-workflow';
import example from '../examples/moments-to-slack.json' with { type: 'json' };
import trigger from '../dist/nodes/Sparkle/SparkleTrigger.node.js';

interface Call {
	method: string;
	url: string;
	headers: IncomingHttpHeaders;
	body: IDataObject | undefined;
}

const node = new trigger.SparkleTrigger();
const hooks = node.webhookMethods.default;
const sample = example.pinData['Sparkle Trigger'][0].json;

let server: Server;
let calls: Call[] = [];
let answers: Array<[status: number, body?: object]> = [];

before(async () => {
	server = createServer((req, res) => {
		let text = '';
		req.on('data', (chunk) => (text += chunk));
		req.on('end', () => {
			const { method = '', url = '', headers } = req;
			calls.push({ method, url, headers, body: text ? JSON.parse(text) : undefined });
			const [status, body] = answers.shift() ?? [500];
			res.writeHead(status, { 'Content-Type': 'application/json' });
			res.end(body && JSON.stringify(body));
		});
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
});

after(() => server.close());

beforeEach(() => {
	calls = [];
	answers = [];
});

/** What n8n hands the node, with Sparkle's API replaced by the fake server. */
function context(
	state: IDataObject,
	overrides: { options?: IDataObject; url?: string; body?: object; delivery?: string } = {},
) {
	const parameters: IDataObject = {
		momentKinds: ['decision', 'pricing_objection'],
		options: overrides.options ?? {},
	};
	return {
		getNode: () => ({ name: 'Sparkle Trigger', type: 'sparkleTrigger', typeVersion: 1 }),
		getWorkflow: () => ({ id: '1', name: 'Renewals', active: true }),
		getNodeParameter: (name: string) => parameters[name],
		getNodeWebhookUrl: () => overrides.url ?? 'https://n8n.example.com/webhook/abc',
		getWorkflowStaticData: () => state,
		getBodyData: () => overrides.body,
		getHeaderData: () => ({ 'idempotency-key': overrides.delivery }),
		helpers: {
			returnJsonArray: (json: IDataObject) => [{ json }],
			async httpRequestWithAuthentication(_credential: string, options: IHttpRequestOptions) {
				const { port } = server.address() as AddressInfo;
				const url = new URL(
					options.url.replace('https://api.sparkle.ai', `http://127.0.0.1:${port}`),
				);
				for (const [key, value] of Object.entries(options.qs ?? {})) {
					url.searchParams.set(key, String(value));
				}
				const response = await fetch(url, {
					method: options.method,
					headers: { 'Content-Type': 'application/json', ...(options.headers as object) },
					body: options.body ? JSON.stringify(options.body) : undefined,
				});
				const text = await response.text();
				return { statusCode: response.status, headers: {}, body: text && JSON.parse(text) };
			},
		},
	} as unknown as IHookFunctions & IWebhookFunctions & ILoadOptionsFunctions;
}

test('switching on creates a destination, and switching off deletes it', async () => {
	const state: IDataObject = {};
	answers = [[201, { id: 'whs_1' }], [204]];

	await hooks.create.call(context(state, { options: { minConfidence: 0.9 } }));
	await hooks.delete.call(context(state));

	assert.deepEqual(calls[0].body, {
		preset: 'n8n',
		name: 'n8n: Renewals',
		url: 'https://n8n.example.com/webhook/abc',
		moment_kinds: ['decision', 'pricing_objection'],
		min_confidence: 0.9,
		include_imports: false,
	});
	assert.match(String(calls[0].headers['idempotency-key']), /^[0-9a-f-]{36}$/);
	assert.deepEqual(
		calls.map(({ method, url }) => `${method} ${url}`),
		['POST /public/v1/destinations', 'DELETE /public/v1/destinations/whs_1'],
	);
	assert.deepEqual(state, {});
});

test('switching off treats a destination that is already gone as deleted', async () => {
	const state: IDataObject = { destinationId: 'whs_1' };
	answers = [[404, { code: 'not_found.webhook' }]];
	assert.equal(await hooks.delete.call(context(state)), true);
	assert.deepEqual(state, {});
});

test('switching off keeps the destination ID when Sparkle is down, and the next start replaces it', async () => {
	const state: IDataObject = {};
	answers = [[201, { id: 'whs_1' }], [503, {}], [204], [201, { id: 'whs_2' }]];
	await hooks.create.call(context(state));
	await assert.rejects(hooks.delete.call(context(state)));
	assert.equal(state.destinationId, 'whs_1');

	const changed = { options: { includeImports: true } };
	assert.equal(await hooks.checkExists.call(context(state, changed)), false);
	await hooks.create.call(context(state, changed));
	assert.equal(calls[2].url, '/public/v1/destinations/whs_1');
	assert.equal(state.destinationId, 'whs_2');
});

test('check-exists asks Sparkle about the saved destination', async () => {
	const state: IDataObject = {};
	assert.equal(await hooks.checkExists.call(context(state)), false);
	assert.equal(calls.length, 0);

	answers = [
		[201, { id: 'whs_1' }],
		[200, { id: 'whs_1' }],
		[404, {}],
		[401, {}],
	];
	await hooks.create.call(context(state));
	assert.equal(await hooks.checkExists.call(context(state)), true);
	assert.equal(await hooks.checkExists.call(context(state)), false);
	await assert.rejects(hooks.checkExists.call(context(state)), /did not accept this API key/);
});

test("a full plan and an unknown moment show Sparkle's own message", async () => {
	const detail =
		'The Free plan includes 3 destinations, and this organization has 3, webhooks included.';
	const message = '"pricing_objection" is not a moment in this organization';
	answers = [
		[403, { code: 'limit.webhook_endpoints', detail }],
		[400, { detail: 'Validation failed', errors: [{ message }] }],
	];
	await assert.rejects(hooks.create.call(context({})), {
		message: `${detail} Delete one in Sparkle or upgrade your plan, then try again.`,
	});
	await assert.rejects(hooks.create.call(context({})), {
		message: `Sparkle did not accept this: ${message}`,
	});
});

test('an n8n address Sparkle cannot reach is refused before calling Sparkle', async () => {
	const local = context({}, { url: 'http://localhost:5678/webhook/abc' });
	await assert.rejects(hooks.create.call(local), /starts with https/);
	assert.equal(calls.length, 0);
});

test("the pick list reads every page of the organization's moments", async () => {
	const a = { name: 'a', label: 'a', when: '', status: 'live' };
	const b = { name: 'b', label: 'b', when: '', status: 'draft' };
	answers = [
		[200, { items: [a], page_info: { has_next_page: true, end_cursor: 'c1' } }],
		[200, { items: [b], page_info: { has_next_page: false, end_cursor: 'c2' } }],
	];
	const options = await node.methods.loadOptions.getMoments.call(context({}));
	assert.equal(calls[1].url, '/public/v1/moments?limit=100&cursor=c1');
	assert.deepEqual(
		options.slice(0, 2).map(({ name, value }) => [name, value]),
		[
			['a', 'a'],
			['b (Draft, Not Sending Yet)', 'b'],
		],
	);
	assert.equal(options.length, 12);
});

test('a delivery starts the workflow once, and a replay of it starts it again', async () => {
	const state: IDataObject = {};
	const receive = (delivery: string, body: object = sample) =>
		node.webhook.call(context(state, { body, delivery }));
	const started = { workflowData: [[{ json: sample }]] };
	assert.deepEqual(await receive('whd_1'), started);
	assert.deepEqual(await receive('whd_1'), {});
	assert.deepEqual(await receive('whd_2'), started);
	assert.deepEqual(await receive('whd_3', { ...sample, type: 'webhook.ping' }), {});
});
