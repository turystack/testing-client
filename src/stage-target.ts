/** A stage the project deploys: `dev`, `stg`, `prd` or one it names (`qa`). */
export type Stage = string

/**
 * What a suite reaches and as whom: the API of one stage — a deployed one,
 * or the apps running locally — its `TEST_API_KEY`, the stage, and the
 * address of every site of it.
 */
export type StageTarget = {
	apiKey: string
	/** The API's origin: `https://api.dev.acme.com`, `http://localhost:3000`. */
	apiUrl: string
	/** Every site by app folder: `<APP>_ORIGIN`, and `AUTH_APP_URL` as `auth`. */
	origins: Record<string, string>
	stage: Stage
}

export type StageEnvironment = Record<string, string | undefined>

const STAGE_NAME = /^[a-z][a-z0-9]{0,11}$/u

/** The emulator's stages, and the spellings that must not pass for a stage other than `prd`. */
const REFUSED_STAGES = [
	'development',
	'e2e',
	'local',
	'prod',
	'production',
	'staging',
]

const ORIGIN = /^([A-Z][A-Z0-9_]*)_ORIGIN$/u

function isStage(value: string | undefined): value is Stage {
	return (
		value !== undefined &&
		STAGE_NAME.test(value) &&
		!REFUSED_STAGES.includes(value)
	)
}

function trimSlashes(value: string): string {
	return value.replace(/\/+$/u, '')
}

/**
 * The variable a site's address is read from: `AUTH_APP_URL` for the sign-in
 * app, `<APP>_ORIGIN` for every other — the names the infra writes to SSM and
 * the API reads its OAuth clients from.
 */
export function originVariable(app: string): string {
	return app === 'auth'
		? 'AUTH_APP_URL'
		: `${app.replaceAll('-', '_').toUpperCase()}_ORIGIN`
}

/**
 * The target, read from the environment: in a workflow from SSM
 * (`turystack-infra env`), locally from the repository's `.env` under
 * whatever the shell exported.
 *
 * Fails before anything runs with the name of what is missing: a run with no
 * address or no key answers 401s that read like a broken app.
 */
export function readStageTarget(
	environment: StageEnvironment = process.env,
): StageTarget {
	const missing = [
		'API_URL',
		'TEST_API_KEY',
		'STAGE',
	].filter((name) => !environment[name])

	if (missing.length > 0) {
		throw new Error(
			`${missing.join(', ')} not set: the E2E suite seeds through the API at API_URL with the stage's TEST_API_KEY, in STAGE (dev, prd). A workflow reads them with turystack-infra env; locally, set them in .env or export them.`,
		)
	}

	const stage = environment.STAGE

	if (!isStage(stage)) {
		throw new Error(
			`STAGE is ${JSON.stringify(stage)}: expected a stage of the project (dev, stg, prd or its own)`,
		)
	}

	const origins: Record<string, string> = {}

	for (const [name, value] of Object.entries(environment)) {
		const app = ORIGIN.exec(name)?.[1]

		if (app && value) {
			origins[app.toLowerCase().replaceAll('_', '-')] = trimSlashes(value)
		}
	}

	if (environment.AUTH_APP_URL) {
		origins.auth = trimSlashes(environment.AUTH_APP_URL)
	}

	return {
		apiKey: environment.TEST_API_KEY ?? '',
		apiUrl: trimSlashes(environment.API_URL ?? ''),
		origins,
		stage,
	}
}

/** The address of one site of the stage, or a failure naming the variable. */
export function siteOrigin(target: StageTarget, app: string): string {
	const origin = target.origins[app]

	if (!origin) {
		throw new Error(
			`no address for the ${app} site: set ${originVariable(app)}`,
		)
	}

	return origin
}

/**
 * Whether the stage is not `prd`: a case that writes outside the production
 * edge is skipped there — `runIf(outsideProduction())(…)`.
 */
export function outsideProduction(
	environment: StageEnvironment = process.env,
): boolean {
	return readStageTarget(environment).stage !== 'prd'
}
