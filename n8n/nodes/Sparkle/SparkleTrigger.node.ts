import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import type {
	IDataObject,
	IHookFunctions,
	ILoadOptionsFunctions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import {
	createDestination,
	deleteDestination,
	destinationExists,
	listCustomMoments,
	type NewDestination,
} from './api';
import { momentOptions } from './moments';

// Kept in the workflow's static data, which n8n rewrites on every delivery, so the list stays short. A
// repeat that arrives after this many other deliveries starts the workflow again.
const REMEMBERED_DELIVERIES = 200;

interface TriggerState {
	destinationId?: string;
	/** What the destination was created with, to notice a change that calls for a new one. */
	destinationSettings?: string;
	recentDeliveries?: string[];
}

export class SparkleTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Sparkle Trigger',
		name: 'sparkleTrigger',
		icon: { light: 'file:../../icons/sparkle.svg', dark: 'file:../../icons/sparkle.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: 'Moment detected',
		description: 'Starts the workflow when a moment you choose happens in a call',
		defaults: {
			name: 'Sparkle Trigger',
		},
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'sparkleApi',
				required: true,
			},
		],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: [
			{
				displayName: 'Trigger On',
				name: 'event',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Moment Detected',
						value: 'momentDetected',
						description: 'When a moment you choose happens in a call',
						action: 'On moment detected',
					},
				],
				default: 'momentDetected',
			},
			{
				displayName: 'Moment Names or IDs',
				name: 'momentKinds',
				type: 'multiOptions',
				typeOptions: {
					loadOptionsMethod: 'getMoments',
				},
				required: true,
				default: [],
				description:
					'What has to happen in a call to start the workflow. Your own moments come first in the list. Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add option',
				default: {},
				options: [
					{
						displayName: 'Include Imported Calls',
						name: 'includeImports',
						type: 'boolean',
						default: false,
						description:
							'Whether to also start the workflow for past calls you import into Sparkle. One import can start it many times.',
					},
					{
						displayName: 'Minimum Confidence',
						name: 'minConfidence',
						type: 'number',
						typeOptions: {
							minValue: 0,
							maxValue: 1,
							numberPrecision: 2,
						},
						default: 0.8,
						description:
							'How sure Sparkle has to be that the moment happened, from 0 to 1. A higher number starts the workflow less often, with fewer mistakes.',
					},
				],
			},
		],
	};

	methods = {
		loadOptions: {
			async getMoments(this: ILoadOptionsFunctions) {
				return momentOptions(await listCustomMoments.call(this));
			},
		},
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const state: TriggerState = this.getWorkflowStaticData('node');
				if (!state.destinationId) return false;
				if (state.destinationSettings !== JSON.stringify(settingsFor(this))) return false;
				return await destinationExists.call(this, state.destinationId);
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const state: TriggerState = this.getWorkflowStaticData('node');
				const settings = settingsFor(this);
				if (!settings.url.startsWith('https://')) {
					throw new NodeOperationError(
						this.getNode(),
						'Sparkle can only send moments to an n8n address that starts with https://',
						{
							description: `This n8n uses ${settings.url}. Use n8n Cloud, or give your n8n a public https address and set it as WEBHOOK_URL.`,
						},
					);
				}
				// Left over when switching off didn't reach Sparkle, or when the settings changed since.
				if (state.destinationId) await deleteDestination.call(this, state.destinationId);
				delete state.destinationId;

				state.destinationId = await createDestination.call(this, {
					name: `n8n: ${this.getWorkflow().name ?? 'workflow'}`.slice(0, 100),
					...settings,
				});
				state.destinationSettings = JSON.stringify(settings);
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const state: TriggerState = this.getWorkflowStaticData('node');
				if (state.destinationId) await deleteDestination.call(this, state.destinationId);
				delete state.destinationId;
				delete state.destinationSettings;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const event = this.getBodyData();
		if (event.type !== 'moment.detected') return {};

		const state: TriggerState = this.getWorkflowStaticData('node');
		const seen = state.recentDeliveries ?? [];
		// The same on every retry and new on a replay, whose event ID is the original's.
		const delivery = this.getHeaderData()['idempotency-key'] as string;
		if (seen.includes(delivery)) return {};
		state.recentDeliveries = [...seen, delivery].slice(-REMEMBERED_DELIVERIES);

		return { workflowData: [this.helpers.returnJsonArray(event)] };
	}
}

function settingsFor(context: IHookFunctions): Omit<NewDestination, 'name'> {
	const options = context.getNodeParameter('options', {}) as IDataObject;
	return {
		url: context.getNodeWebhookUrl('default') ?? '',
		moment_kinds: context.getNodeParameter('momentKinds') as string[],
		min_confidence: (options.minConfidence as number | undefined) ?? 0,
		include_imports: options.includeImports === true,
	};
}
