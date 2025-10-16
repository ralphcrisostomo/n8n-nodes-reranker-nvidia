import {
	INodeType,
	INodeTypeDescription,
	ISupplyDataFunctions,
	SupplyData,
	NodeConnectionTypes,
} from 'n8n-workflow';

export class RerankerNvidia implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Reranker NVIDIA',
		name: 'rerankerNvidia',
		icon: { light: 'file:RerankerNvidia.svg', dark: 'file:RerankerNvidia.svg' },
		group: ['transform'],
		version: 1,
		description:
			'Use Nvidia Reranker to reorder documents after retrieval from a vector store by relevance to the given query.',
		defaults: {
			name: 'Reranker NVIDIA',
		},
		requestDefaults: {
			ignoreHttpStatusErrors: true,
			baseURL: '={{ $credentials.host }}',
		},
		credentials: [
			{
				name: 'rerankerNvidiaApi',
				required: true,
			},
		],
		codex: {
			categories: ['AI'],
			subcategories: {
				AI: ['Rerankers'],
			},
			resources: {
				primaryDocumentation: [
					{
						url: 'https://build.nvidia.com/nvidia/rerank-qa-mistral-4b?snippet_tab=Node',
					},
				],
			},
		},
		inputs: [],
		outputs: [NodeConnectionTypes.AiReranker],
		outputNames: ['Reranker'],
		properties: [
			{
				displayName: 'Model',
				name: 'model',
				type: 'string',
				default: 'nv-rerank-qa-mistral-4b:1',
				description: 'The model that should be used to rerank the documents',
				required: true,
			},
			{
				displayName: 'Top N',
				name: 'topN',
				type: 'number',
				description: 'The maximum number of documents to return after reranking',
				default: 3,
			},
		],
	};

	async supplyData(this: ISupplyDataFunctions, itemIndex: number): Promise<SupplyData> {
		this.logger.debug('Supply data for reranking Nvidia');

		const rerank = async (documents: any, query: any) => {
			const credentials = (await this.getCredentials('rerankerNvidiaApi')) as {
				baseUrl: string;
				apiKey?: string;
			};
			const model = this.getNodeParameter('model', itemIndex) as string;
			const topN = this.getNodeParameter('topN', itemIndex) as number;
			const headers: Record<string, string> = { 'Content-Type': 'application/json' };
			if (credentials.apiKey) headers.Authorization = `Bearer ${credentials.apiKey}`;
			const baseUrl = (credentials.baseUrl || '').replace(/\/+$/, '');
			const url = `${baseUrl}`;
			const payload = {
				model: model,
				query: {
					text: query,
				},
				passages: documents.map((doc: any) => {
					return {
						text: doc.pageContent,
					};
				}),
			};
			const requestParams: any = {
				method: 'POST',
				url,
				headers,
				body: JSON.stringify(payload),
				json: true,
			};
			const results = (await this.helpers.httpRequest(requestParams)) as any;

			const rankings = results?.rankings ?? [];
			const limit = topN > rankings.length ? rankings.length : topN;
			const sliced = rankings?.slice(0, limit);

			return sliced.map((result: any) => ({
				index: result.index,
				relevanceScore: result.logit,
			}));
		};

		const compressDocuments = async (documents: any, query: any) => {
			if (!documents || documents.length === 0) return [];
			const results = await rerank(documents, query);
			const finalResults = [];
			for (let i = 0; i < results.length; i += 1) {
				const result = results[i];
				const doc = documents[result.index];
				doc.metadata = doc.metadata || {};
				doc.metadata.relevanceScore = result.relevanceScore;
				finalResults.push(doc);
			}
			return finalResults;
		};

		return {
			response: {
				compressDocuments,
			},
		};
	}
}
