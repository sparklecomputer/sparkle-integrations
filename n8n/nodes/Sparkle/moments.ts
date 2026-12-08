import type { INodePropertyOptions } from 'n8n-workflow';
import type { CustomMoment } from './api';

const BUILT_IN: INodePropertyOptions[] = [
	{ name: 'Action Request', value: 'request.do', description: 'Someone asks for or promises work' },
	{ name: 'Decision', value: 'decision', description: 'The people talking settle how to proceed' },
	{
		name: 'Find Request',
		value: 'request.find',
		description: 'Someone asks to pull up something that already exists',
	},
	{ name: 'Ideas Wanted', value: 'ideas_wanted', description: 'Someone asks for options or ideas' },
	{
		name: 'Knowledge Gap',
		value: 'knowledge_gap',
		description: 'A fact nobody on the call knows, or is unsure about',
	},
	{ name: 'Next Steps', value: 'next_steps', description: 'Someone asks what happens next' },
	{
		name: 'Open Question',
		value: 'question.open',
		description: 'A question to nobody in particular',
	},
	{
		name: 'Question for Someone',
		value: 'question.directed',
		description: 'A question to one person on the call',
	},
	{
		name: 'Reference',
		value: 'reference',
		description: 'A law, method or document someone mentions from memory',
	},
	{
		name: 'Work Item',
		value: 'work_item',
		description: 'A bug, a wish or a fix that comes up and needs writing down',
	},
];

const NOT_SENDING = {
	draft: ' (Draft, Not Sending Yet)',
	disabled: ' (Switched Off)',
	live: '',
};

/** The organization's own moments first, then the built-in ones. */
export function momentOptions(custom: CustomMoment[]): INodePropertyOptions[] {
	return [
		...custom.map(({ name, label, status, when }) => ({
			name: `${label}${NOT_SENDING[status]}`,
			value: name,
			description: when,
		})),
		...BUILT_IN,
	];
}
