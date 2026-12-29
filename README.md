<div align="center">
  <a href="https://tury.dev"><img src="https://tury.dev/logo.svg" alt="Turystack" width="88" height="88" /></a>
  <h1>@turystack/testing-client</h1>
  <p>The HTTP client an E2E suite uses to open a test run, create its people and clean up after it.</p>
  <p>
    <a href="https://www.npmjs.com/package/@turystack/testing-client"><img src="https://img.shields.io/npm/v/@turystack/testing-client" alt="npm version" /></a>
    <a href="https://github.com/turystack/testing-client/actions/workflows/typecheck.yml"><img src="https://github.com/turystack/testing-client/actions/workflows/typecheck.yml/badge.svg?branch=main" alt="Typecheck and Lint" /></a>
    <a href="https://github.com/turystack/testing-client/actions/workflows/tests.yml"><img src="https://github.com/turystack/testing-client/actions/workflows/tests.yml/badge.svg?branch=main" alt="Tests" /></a>
    <a href="https://github.com/turystack/testing-client/actions/workflows/build.yml"><img src="https://github.com/turystack/testing-client/actions/workflows/build.yml/badge.svg?branch=main" alt="Build" /></a>
    <a href="https://github.com/turystack/testing-client/actions/workflows/tests.yml"><img src="https://img.shields.io/badge/coverage-%E2%89%A585%25%20per%20file-brightgreen" alt="Coverage of at least 85% in every file" /></a>
    <a href="https://www.typescriptlang.org"><img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&amp;logoColor=white" alt="TypeScript" /></a>
    <a href="https://github.com/turystack/testing-client/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license" /></a>
  </p>
  <p>
    <a href="https://github.com/turystack/testing-client#readme">Documentation</a> ·
    <a href="https://www.npmjs.com/package/@turystack/testing-client">npm</a> ·
    <a href="https://github.com/turystack/testing-client/issues">Issues</a>
  </p>
</div>

## What it solves

- **A run per execution:** everything the suite creates belongs to it, and `cleanup()` removes it.
- **People ready to use:** a tenant with its owner, or a platform operator with the keys a test needs.
- **The mailbox:** a test reads the code or the link the product sent, without an inbox.
- **The stage from the environment:** `readStageTarget` fails before the first test, naming what is missing.
- **Plain `fetch`:** no test runner and no dependency, so web and native suites share it.

## Installation

```bash
pnpm add -D @turystack/testing-client
```

Node 20 or later. The API under test serves the test audience, `/api/v1/test`, from `@turystack/nestjs-testing`.

## Example

```ts
import { readStageTarget, TestAudienceClient } from '@turystack/testing-client'

const target = readStageTarget() // API_URL, TEST_API_KEY and STAGE
const audience = new TestAudienceClient(target)
const run = await audience.openRun()

await audience.assertRunIsSeen(run.runId)

try {
  const tenant = await run.createTenant('orders')
  // …the suite signs in as tenant.email and uses the product

  const message = await run.lastMessage(tenant.email, 'iam.code')
} finally {
  await run.cleanup()
}
```

## API

| Export | What it does |
|---|---|
| `readStageTarget(environment?)` | Reads `API_URL`, `TEST_API_KEY`, `STAGE` and the address of every site. It throws, naming the variables that are missing |
| `siteOrigin(target, app)` | The address of one site: `AUTH_APP_URL` for `auth`, `<APP>_ORIGIN` for the others |
| `originVariable(app)` | The name of the variable that address is read from |
| `outsideProduction(environment?)` | `true` when the stage is not `prd`, to skip a case that writes |
| `new TestAudienceClient(target)` | The client of `/api/v1/test`: `openRun()` opens a run, `run(runId)` returns to one already open, `assertRunIsSeen(runId)` throws where the product's routes do not see the run (an edge that drops its headers) |
| `TestAudienceRequestError` | A refusal of the API, with its `status` and `body` |

A run, `TestRunClient`:

| Method | What it does |
|---|---|
| `createTenant(label)` | An organization and its owner, made by the tenant factory of the project |
| `createOperator(label, { keys?, transactionId? })` | A platform operator. With `keys`, they hold those and no other. With `transactionId`, they complete the authorization in progress, and `redirect_to` says where the browser goes next |
| `messagesTo(to)` | Every message the product sent to an address of the run, oldest first |
| `lastMessage(to, template?)` | The last one, of one template when given, or `undefined` |
| `cleanup()` | Removes everything the run created. A second call removes nothing |

The types come with them: `Stage`, `StageEnvironment`, `StageTarget`, `TestMessage`, `TestOperator`, `TestRunCleanupReport` and `TestTenant`.

## The stage

| Variable | Value |
|---|---|
| `API_URL` | The origin of the API: `https://api.dev.acme.com` or `http://localhost:3000` |
| `TEST_API_KEY` | The key of the test audience in that stage, sent as `x-api-key` |
| `STAGE` | A stage the project deploys: `dev`, `stg`, `prd` or its own |
| `AUTH_APP_URL`, `<APP>_ORIGIN` | The address of each site: `CONSOLE_ORIGIN` is read as `origins.console` |

`@turystack/react-testing` uses this client for the E2E suite of a web app.

## Documentation

This README is the whole reference.

## Development

```bash
pnpm install
pnpm typecheck
pnpm check
pnpm test
pnpm build
```

## License

[MIT](https://github.com/turystack/testing-client/blob/main/LICENSE) © Turystack
