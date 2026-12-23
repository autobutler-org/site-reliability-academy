# The wire contract

The schemas for everything that crosses the wire between this site and `graupel-api`: requests,
responses and the errors the API returns.

`graupel-api` keeps a byte-for-byte copy of this directory and its CI fails when the copy differs
from the commit it pins, so:

- A file here imports only from this directory and from Zod.
- A contract change starts here, in a pull request to this repository.

[ADR 0001](../../../docs/decisions/0001-architecture-and-functional-conventions.md), decision 3,
is the record.

## Endpoints

| Request                                         | Body                        | Response                     |
| ----------------------------------------------- | --------------------------- | ---------------------------- |
| `GET /me`                                       |                             | `MeResponse`                 |
| `POST /exercises/{id}/attempts`                 | `StartAttemptRequest`       | `Attempt`                    |
| `GET /attempts/{id}`                            |                             | `Attempt`                    |
| `POST /attempts/{id}/submit`                    | `SubmitAttemptRequest`      | `Attempt`                    |
| `GET /attempts/{id}/alerts`                     |                             | `AlertListResponse`          |
| `POST /attempts/{id}/alerts/{alertId}/ack`      |                             | `Alert`                      |
| `POST /attempts/{id}/alerts/{alertId}/silence`  | `SilenceAlertRequest`       | `Alert`                      |
| `POST /attempts/{id}/room`                      | `PostRoomMessageRequest`    | `Message`                    |
| `POST /attempts/{id}/runner-token`              |                             | `RunnerTokenResponse`        |
| `POST /runner/report`                           | `RunnerReportRequest`       | `RunnerReportResponse`       |
| `POST /ingest/alertmanager`                     | `IngestAlertmanagerRequest` | `IngestAlertmanagerResponse` |
| `GET /session`                                  |                             | `Session`                    |
| `GET /auth/github` (proposed, see below)        |                             | a redirect to GitHub         |
| `POST /auth/logout`                             | `LogoutRequest`             | `LogoutResponse`             |
| `POST /auth/logout-all`                         | `LogoutRequest`             | `LogoutResponse`             |
| `DELETE /me`                                    | `DeleteAccountRequest`      | `DeleteAccountResponse`      |
| `GET /me/grades`                                |                             | `GradeRecordListResponse`    |
| `POST /attempts/{id}/postmortem`                | `PostmortemSubmission`      | `PostmortemCheckResult`      |
| `POST /attempts/{id}/rematch`                   | `RematchSubmission`         | `RematchRecord`              |
| `GET /exercises/{id}/prevention`                |                             | `PreventionStatus`           |
| `GET /acts/{id}/review`                         |                             | `ActReviewSummary`           |
| `GET /me/favors`                                |                             | `FavorListResponse`          |
| `GET /videos`                                   |                             | `VideoManifestResponse`      |
| `POST /lectures/{id}/playback`                  |                             | `SignedPlaybackResponse`     |
| `POST /lectures/{id}/quiz`                      | `SubmitLectureQuizRequest`  | `LectureQuizResult`          |
| `GET /me/entitlements`                          |                             | `EntitlementListResponse`    |
| `POST /billing/checkout`                        | `CheckoutSessionRequest`    | `CheckoutSessionResponse`    |
| `POST /billing/portal`                          |                             | `BillingPortalResponse`      |

`POST /runner/report` and `POST /ingest/alertmanager` are called from the learner's lab, not the browser. They authenticate with the runner
token as `Authorization: Bearer <token>`, and the token names the one attempt they act on.

`GET /auth/github` is **proposed and not yet confirmed by `graupel-api`**. It is where the site's
"Sign in with GitHub" link sends the browser, as a top-level navigation with no parameters: the site
passes no return URL, and the API decides where the learner lands afterwards. The site holds the
path in one constant, `SIGN_IN_PATH` in `apps/web/src/api/http.ts`.

Every non-2xx response is a `WireError`.

## Scenarios

`scenario.ts` holds what an exercise's scenario is made of. No endpoint returns these yet.

- `ScenarioPack` is what an author writes and the API reads: where the exercise runs, what the
  runtime must provide, the SLO, the pool of seeded variants with the fault each one injects, the
  scripted timeline and the practice hint ladder. Times in a timeline are milliseconds from the
  start of the attempt.
- `LearnerScenarioBrief` is the part of a pack a learner may be sent. It is strict: a brief that
  carries a fault, the variant pool or any other field is rejected, not trimmed.
- `ErrorBudgetScore` is how an attempt spent its error budget.

## The answer key

`answerKey.ts` holds `AnswerKeySchema`: for one variant, the causal chain, the evidence a learner
must find, the red herrings (the alerts that are noise among them), what counts as mitigated and
the rubric. It is here so the API parses the private `sra-assessments` repository with the same
schema the samples in this repository are tested against.

- **`index.ts` does not export it,** and no learner-facing schema imports it, so a response type
  built from the index cannot hold a key. The API imports `./answerKey` by name where it grades.
- **Every key and every variant says whether it is a sample.** The only keys in this repository are
  the samples under `packages/domain/__fixtures__/scenarios/`, marked `"sample": true`.
  `make check/answer-keys` fails on any other.

## Rules the shapes hold

- **An alert never says whether it is noise.** That lives in the private answer key. No learner-facing
  schema has a field for it, and the schemas drop a field they do not name.
- **A runner report carries symptom state and nothing else.** `RunnerReportRequestSchema` is strict:
  a report with any other field, a free-text symptom or more than 64 symptoms is rejected, so a
  credential or a cluster dump cannot ride along.
- **`variantChoice` is honored only under `practice`,** and `clockMode` never changes the grade.
- **A room message with a `statusUpdate` is a status page post.** Its `body` is the update's text.
- **`GET /me` is unchanged, and its `grades` are what unlocks a module.** `GET /me/grades` is the
  fuller record: one `GradeRecord` per graded piece of work, keyed by `lectureId` for a lecture quiz
  and by `exerciseId` for everything else, with the commit it was graded at when there was one.
- **A favor is not a grade.** `FavorRecord` has no exercise and its `outcome` shares no value with a
  grade's, so no grade schema accepts one, and nothing that reads grades is sent favors.
- **A postmortem may arrive unfinished.** `PostmortemSubmissionSchema` takes blank sections; saying
  what is missing is the job of the checks in `PostmortemCheckResult`.
- **A session carries the CSRF token and the header to send it in,** never a GitHub token. An
  account is deleted by sending the signed-in login back as `confirmLogin`.
- **Billing responses are a redirect `url` and nothing else.** They are strict, as is the checkout
  request, so card data has no field to arrive in. An entitlement is a capability name with the
  times it holds between; the contract fixes no list of capabilities and no price.
- **Every URL is `https`.** A signed playback URL is good until its `expiresAt`; ask for a new one
  after that. A manifest entry of kind `brief` is a lecture with no video yet.
- **A commit is its full SHA-1 or SHA-256 in lowercase hex,** never a branch or a short id.
- **Times are milliseconds since the Unix epoch,** except the RFC 3339 `startsAt` and `endsAt` that
  Alertmanager sends.
