import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class SparkleApi implements ICredentialType {
	name = 'sparkleApi';

	displayName = 'Sparkle API';

	icon: Icon = { light: 'file:../icons/sparkle.svg', dark: 'file:../icons/sparkle.dark.svg' };

	documentationUrl =
		'https://github.com/sparklecomputer/sparkle-integrations/tree/main/n8n#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'e.g. spk_test_...',
			description:
				'Create one in Sparkle under <a href="https://app.sparkle.ai/settings/api-keys" target="_blank">Settings > API keys</a>. A test key sends moments from test calls only, and a live key from live calls only.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				'X-API-Key': '={{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api.sparkle.ai/public/v1',
			url: '/me',
		},
		rules: [
			{
				type: 'responseSuccessBody',
				properties: {
					key: 'type',
					value: 'personal_access_token',
					message:
						'This is a personal access token. Use an API key instead: it starts with spk_test_ or spk_live_.',
				},
			},
		],
	};
}
