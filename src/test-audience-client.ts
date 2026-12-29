import type { StageTarget } from './stage-target.js'

const API_KEY_HEADER = 'x-api-key'
const RUN_HEADER = 'x-test-run-id'
const BASE_PATH = '/api/v1/test'

/**
 * A tenant of the run, as the project's tenant factory returns it:
 * `organization_id`, `user_id` and `email`, plus what the factory adds (the
 * owner's password, the phone).
 */
export type TestTenant = {
	email: string
	organization_id: string
	user_id: string
	[key: string]: unknown
}

/**
 * A platform operator of the run: a person at the run's address in the
 * platform organization, and where the completed authorization sends the
 * browser.
 */
export type TestOperator = {
	email: string
	/** The keys of the operator's run-scoped role: present exactly when `keys` were asked. */
	keys?: string[]
	organization_id: string
	/** Present when a `transactionId` was given. */
	redirect_to?: string
	user_id: string
	[key: string]: unknown
}

/** What `DELETE /test/runs/{run_id}` removed. */
export type TestRunCleanupReport = {
	ledger_removed: boolean
	run_id: string
	tables: Record<string, number>
	[key: string]: unknown
}

/**
 * A message the product sent to an address of the run: an email's
 * `template` (`iam.code`) and the properties it was sent with (`code`, …).
 */
export type TestMessage = Record<string, unknown> & {
	template?: string
	to: string
}

/** A refusal of the test audience, with what it answered. */
export class TestAudienceRequestError extends Error {
	readonly body: unknown
	readonly status: number

	constructor(status: number, body: unknown, route: string) {
		super(`${route} answered ${status}: ${JSON.stringify(body)}`)
		this.name = 'TestAudienceRequestError'
		this.status = status
		this.body = body
	}
}

/**
 * A suite's side of the test audience (`/api/v1/test`): plain HTTP from the
 * runner — never from the page or the app under test — with the stage's key.
 * It opens the execution's run; the run's own calls go through the
 * `TestRunClient` it returns.
 */
export class TestAudienceClient {
	constructor(
		private readonly target: Pick<StageTarget, 'apiKey' | 'apiUrl'>,
	) {}

	async request<TAnswer>(
		method: string,
		path: string,
		body?: unknown,
	): Promise<TAnswer> {
		const route = `${method} ${BASE_PATH}${path}`
		const response = await fetch(`${this.target.apiUrl}${BASE_PATH}${path}`, {
			body: body === undefined ? undefined : JSON.stringify(body),
			headers: {
				[API_KEY_HEADER]: this.target.apiKey,
				'content-type': 'application/json',
			},
			method,
		})
		const text = await response.text()
		const answered: unknown = text === '' ? undefined : JSON.parse(text)

		if (!response.ok) {
			throw new TestAudienceRequestError(response.status, answered, route)
		}

		return answered as TAnswer
	}

	async openRun(): Promise<TestRunClient> {
		const { run_id } = await this.request<{
			run_id: string
		}>('POST', '/runs')

		return this.run(run_id)
	}

	/**
	 * Refuses to start a suite whose run the product routes do not see: an
	 * edge that drops the headers would make its writes real data. The path is
	 * no route of the product; the API names the run back whatever it answers.
	 */
	async assertRunIsSeen(runId: string): Promise<void> {
		const response = await fetch(
			`${this.target.apiUrl}/api/v1/test-run-probe`,
			{
				headers: {
					[API_KEY_HEADER]: this.target.apiKey,
					[RUN_HEADER]: runId,
				},
				method: 'POST',
			},
		)

		await response.body?.cancel()

		if (response.headers.get(RUN_HEADER) !== runId) {
			throw new Error(
				`${this.target.apiUrl} does not see the run a request names: its edge must forward x-test-run-id and x-api-key to the API and x-test-run-id back, and the API must run @turystack/nestjs-testing 2 or later`,
			)
		}
	}

	/** A client for a run already open — the id the global setup provided. */
	run(runId: string): TestRunClient {
		return new TestRunClient(this, runId)
	}
}

/** One run: its tenants, its operators, its mailbox and its cleanup. */
export class TestRunClient {
	constructor(
		private readonly audience: TestAudienceClient,
		readonly runId: string,
	) {}

	/** A tenant of the run — organization and owner — created through the product. */
	createTenant(label: string): Promise<TestTenant> {
		return this.audience.request('POST', `/runs/${this.runId}/tenants`, {
			label,
		})
	}

	/**
	 * A platform operator of the run, through the product: a person at the
	 * run's address (`label` names it, apart from the tenants'), with a
	 * platform role, removed by the cleanup. Given the `transactionId` of an
	 * authorization in progress, the operator completes it: `redirect_to` is
	 * where the browser goes next, as after a sign-in.
	 *
	 * Given `keys`, the operator holds those and no other — a run-scoped
	 * platform role of their own, each key of the platform audience. The same
	 * label is the same person: asked again with other keys, the audience
	 * answers `409 testing.operator_keys_conflict` — use another label.
	 */
	createOperator(
		label: string,
		options: {
			keys?: readonly string[]
			transactionId?: string
		} = {},
	): Promise<TestOperator> {
		return this.audience.request('POST', `/runs/${this.runId}/operators`, {
			...(options.keys === undefined
				? {}
				: {
						keys: [
							...options.keys,
						],
					}),
			label,
			transaction_id: options.transactionId,
		})
	}

	/**
	 * Every message the product sent to an address of the run, oldest first.
	 * A test reads what the person would have read — a code, a link — from
	 * here, never from a screen.
	 */
	async messagesTo(to: string): Promise<TestMessage[]> {
		const answered = await this.audience.request<{
			messages: string[]
		}>('GET', `/runs/${this.runId}/messages?to=${encodeURIComponent(to)}`)

		return answered.messages.map(
			(message) => JSON.parse(message) as TestMessage,
		)
	}

	/** The last message sent to the address — of one template when given — or undefined. */
	async lastMessage<TMessage extends TestMessage = TestMessage>(
		to: string,
		template?: string,
	): Promise<TMessage | undefined> {
		const messages = await this.messagesTo(to)
		const matching = messages.filter(
			(message) => template === undefined || message.template === template,
		)

		return matching[matching.length - 1] as TMessage | undefined
	}

	/** Removes everything the run created. Calling it twice removes nothing the second time. */
	cleanup(): Promise<TestRunCleanupReport> {
		return this.audience.request('DELETE', `/runs/${this.runId}`)
	}
}
