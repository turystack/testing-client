import { afterEach, describe, expect, it, vi } from 'vitest'

import {
	outsideProduction,
	readStageTarget,
	siteOrigin,
	TestAudienceClient,
	TestAudienceRequestError,
} from './index.js'

const ENVIRONMENT = {
	API_URL: 'https://api.dev.acme.com/',
	AUTH_APP_URL: 'https://auth.dev.acme.com/',
	CONSOLE_ORIGIN: 'https://console.dev.acme.com',
	STAGE: 'dev',
	TEST_API_KEY: 'key',
}

function answering(status: number, body?: unknown) {
	return vi.fn(
		async (_url: string, _init?: RequestInit) =>
			new Response(body === undefined ? '' : JSON.stringify(body), {
				status,
			}),
	)
}

afterEach(() => {
	vi.unstubAllGlobals()
})

describe('readStageTarget', () => {
	it('reads the API, the key, the stage and every site', () => {
		expect(readStageTarget(ENVIRONMENT)).toEqual({
			apiKey: 'key',
			apiUrl: 'https://api.dev.acme.com',
			origins: {
				auth: 'https://auth.dev.acme.com',
				console: 'https://console.dev.acme.com',
			},
			stage: 'dev',
		})
	})

	it('names what is missing', () => {
		expect(() =>
			readStageTarget({
				STAGE: 'dev',
			}),
		).toThrow(/^API_URL, TEST_API_KEY not set/)
	})

	it("takes a stage of the project's own, and refuses what is none", () => {
		expect(
			readStageTarget({
				...ENVIRONMENT,
				STAGE: 'qa',
			}).stage,
		).toBe('qa')

		for (const stage of [
			'prod',
			'local',
			'pre-prod',
		]) {
			expect(() =>
				readStageTarget({
					...ENVIRONMENT,
					STAGE: stage,
				}),
			).toThrow(`STAGE is "${stage}": expected a stage of the project`)
		}
	})

	it('answers the address of a site, a hyphen in its name included', () => {
		const target = readStageTarget({
			...ENVIRONMENT,
			BACK_OFFICE_ORIGIN: 'https://back-office.dev.acme.com//',
			CONSOLE_ORIGIN: '',
		})

		expect(siteOrigin(target, 'auth')).toBe('https://auth.dev.acme.com')
		expect(siteOrigin(target, 'back-office')).toBe(
			'https://back-office.dev.acme.com',
		)
		expect(target.origins).not.toHaveProperty('console')
	})

	it('names the variable of a site with no address', () => {
		const { AUTH_APP_URL: _, ...withoutSites } = ENVIRONMENT

		expect(() =>
			siteOrigin(readStageTarget(ENVIRONMENT), 'backoffice'),
		).toThrow('no address for the backoffice site: set BACKOFFICE_ORIGIN')
		expect(() => siteOrigin(readStageTarget(withoutSites), 'auth')).toThrow(
			'no address for the auth site: set AUTH_APP_URL',
		)
	})

	it('tells production apart', () => {
		expect(outsideProduction(ENVIRONMENT)).toBe(true)
		expect(
			outsideProduction({
				...ENVIRONMENT,
				STAGE: 'prd',
			}),
		).toBe(false)
	})
})

describe('TestAudienceClient', () => {
	it('opens a run with the stage key, and reads its last message of a template', async () => {
		const fetch = vi
			.fn()
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({
						run_id: 'e2e-1',
					}),
					{
						status: 201,
					},
				),
			)
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({
						messages: [
							JSON.stringify({
								code: '111111',
								template: 'iam.code',
								to: 'ana@e2e.test',
							}),
							JSON.stringify({
								template: 'iam.welcome',
								to: 'ana@e2e.test',
							}),
						],
					}),
					{
						status: 200,
					},
				),
			)

		vi.stubGlobal('fetch', fetch)

		const run = await new TestAudienceClient(
			readStageTarget(ENVIRONMENT),
		).openRun()
		const message = await run.lastMessage('ana@e2e.test', 'iam.code')

		expect(run.runId).toBe('e2e-1')
		expect(message?.code).toBe('111111')
		expect(fetch.mock.calls[0]).toEqual([
			'https://api.dev.acme.com/api/v1/test/runs',
			expect.objectContaining({
				headers: expect.objectContaining({
					'x-api-key': 'key',
				}),
				method: 'POST',
			}),
		])
		expect(fetch.mock.calls[1]?.[0]).toBe(
			'https://api.dev.acme.com/api/v1/test/runs/e2e-1/messages?to=ana%40e2e.test',
		)
	})

	it('refuses to start where the product routes do not see the run', async () => {
		const audience = new TestAudienceClient(readStageTarget(ENVIRONMENT))
		const fetch = vi.fn(
			async (_url: string, _init: RequestInit) =>
				new Response('', {
					headers: {
						'x-test-run-id': 'e2e-1',
					},
					status: 404,
				}),
		)

		vi.stubGlobal('fetch', fetch)

		await expect(audience.assertRunIsSeen('e2e-1')).resolves.toBeUndefined()
		expect(fetch).toHaveBeenCalledWith(
			'https://api.dev.acme.com/api/v1/test-run-probe',
			{
				headers: {
					'x-api-key': 'key',
					'x-test-run-id': 'e2e-1',
				},
				method: 'POST',
			},
		)
		await expect(audience.assertRunIsSeen('e2e-2')).rejects.toThrow(
			'does not see the run a request names',
		)
	})

	it('throws the refusal with what the audience answered', async () => {
		vi.stubGlobal(
			'fetch',
			answering(401, {
				code: 'UNAUTHORIZED',
			}),
		)

		const refusal = await new TestAudienceClient(readStageTarget(ENVIRONMENT))
			.openRun()
			.catch((error: unknown) => error)

		expect(refusal).toBeInstanceOf(TestAudienceRequestError)
		expect(refusal).toMatchObject({
			body: {
				code: 'UNAUTHORIZED',
			},
			message: 'POST /api/v1/test/runs answered 401: {"code":"UNAUTHORIZED"}',
			status: 401,
		})
	})

	it('sends only the keys asked for an operator, and cleans the run up', async () => {
		const fetch = answering(200, {})

		vi.stubGlobal('fetch', fetch)

		const run = new TestAudienceClient(readStageTarget(ENVIRONMENT)).run(
			'e2e-1',
		)

		await run.createOperator('admin', {
			keys: [
				'backoffice:role.read',
			],
		})
		await run.createOperator('plain')
		await run.cleanup()

		expect(
			fetch.mock.calls.map(([url, init]) => [
				url,
				init?.method,
				init?.body,
			]),
		).toEqual([
			[
				'https://api.dev.acme.com/api/v1/test/runs/e2e-1/operators',
				'POST',
				'{"keys":["backoffice:role.read"],"label":"admin"}',
			],
			[
				'https://api.dev.acme.com/api/v1/test/runs/e2e-1/operators',
				'POST',
				'{"label":"plain"}',
			],
			[
				'https://api.dev.acme.com/api/v1/test/runs/e2e-1',
				'DELETE',
				undefined,
			],
		])
	})
})
