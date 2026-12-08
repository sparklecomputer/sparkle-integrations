// Every call the node makes to Sparkle's public API, and the words a refusal is shown in.
import { randomUUID } from 'crypto';
import { NodeApiError } from 'n8n-workflow';
import type {
	IDataObject,
	IHookFunctions,
	IHttpRequestMethods,
	ILoadOptionsFunctions,
	IN8nHttpFullResponse,
	JsonObject,
} from 'n8n-workflow';

const BASE_URL = 'https://api.sparkle.ai/public/v1';

export interface NewDestination {
	name: string;
	url: string;
	moment_kinds: string[];
	min_confidence: number;
	include_imports: boolean;
}

export interface CustomMoment {
	name: string;
	label: string;
	when: string;
	status: 'draft' | 'live' | 'disabled';
}

interface Page<T> {
	items: T[];
	page_info: { has_next_page: boolean; end_cursor: string | null };
}

interface Refusal {
	code?: string;
	detail?: string;
	errors?: Array<{ message: string }>;
}

type Context = IHookFunctions | ILoadOptionsFunctions;

export async function createDestination(
	this: IHookFunctions,
	destination: NewDestination,
): Promise<string> {
	const response = await request.call(this, 'POST', '/destinations', {
		body: { preset: 'n8n', ...destination },
	});
	return (response.body as { id: string }).id;
}

export async function destinationExists(this: IHookFunctions, id: string): Promise<boolean> {
	const response = await request.call(this, 'GET', `/destinations/${id}`, { allowMissing: true });
	return response.statusCode !== 404;
}

/** A destination that is already gone counts as deleted. */
export async function deleteDestination(this: IHookFunctions, id: string): Promise<void> {
	await request.call(this, 'DELETE', `/destinations/${id}`, { allowMissing: true });
}

export async function listCustomMoments(this: ILoadOptionsFunctions): Promise<CustomMoment[]> {
	const moments: CustomMoment[] = [];
	let cursor: string | null = null;
	do {
		const response = await request.call(this, 'GET', '/moments', {
			qs: { limit: 100, ...(cursor && { cursor }) },
		});
		const page = response.body as Page<CustomMoment>;
		moments.push(...page.items);
		cursor = page.page_info.has_next_page ? page.page_info.end_cursor : null;
	} while (cursor);
	return moments;
}

async function request(
	this: Context,
	method: IHttpRequestMethods,
	path: string,
	options: { qs?: IDataObject; body?: IDataObject; allowMissing?: boolean } = {},
): Promise<IN8nHttpFullResponse> {
	const response: IN8nHttpFullResponse = await this.helpers.httpRequestWithAuthentication.call(
		this,
		'sparkleApi',
		{
			method,
			url: `${BASE_URL}${path}`,
			qs: options.qs,
			body: options.body,
			headers: method === 'POST' ? { 'Idempotency-Key': randomUUID() } : {},
			json: true,
			returnFullResponse: true,
			ignoreHttpStatusErrors: true,
		},
	);
	const { statusCode } = response;
	if (statusCode < 400 || (statusCode === 404 && options.allowMissing)) return response;

	const body = response.body as JsonObject;
	throw new NodeApiError(this.getNode(), body, {
		httpCode: String(statusCode),
		...explain(statusCode, body as Refusal),
	});
}

function explain(status: number, refusal: Refusal): { message: string; description: string } {
	if (refusal.code === 'limit.webhook_endpoints') {
		return {
			message: `${refusal.detail} Delete one in Sparkle or upgrade your plan, then try again.`,
			description:
				'Each published workflow with a Sparkle Trigger uses one, and so does listening for a test event. Open https://app.sparkle.ai to delete one or change your plan.',
		};
	}
	if (status === 401) {
		return {
			message: 'Sparkle did not accept this API key. Check the key in your Sparkle credential.',
			description:
				'It may have been revoked or expired. Create a new one at https://app.sparkle.ai/settings/api-keys.',
		};
	}
	if (refusal.code === 'forbidden.insufficient_permissions') {
		return {
			message:
				'This Sparkle API key is not allowed to do this. Use a key with the editor or owner role.',
			description:
				'Create one that is not limited to certain permissions at https://app.sparkle.ai/settings/api-keys.',
		};
	}
	if (status === 429 || status >= 500) {
		return {
			message: 'Sparkle could not answer right now. Wait a minute, then try again.',
			description: 'If this keeps happening, write to support@sparkle.ai.',
		};
	}
	const reasons = refusal.errors?.map((error) => error.message).join('. ');
	return {
		message: `Sparkle did not accept this: ${reasons || refusal.detail || `status ${status}`}`,
		description: 'Check the settings of the Sparkle Trigger node, then try again.',
	};
}
