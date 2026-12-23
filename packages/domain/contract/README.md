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

The last two are called from the learner's lab, not the browser. They authenticate with the runner
token as `Authorization: Bearer <token>`, and the token names the one attempt they act on.

Every non-2xx response is a `WireError`.

## Rules the shapes hold

- **An alert never says whether it is noise.** That lives in the private answer key. No learner-facing
  schema has a field for it, and the schemas drop a field they do not name.
- **A runner report carries symptom state and nothing else.** `RunnerReportRequestSchema` is strict:
  a report with any other field, a free-text symptom or more than 64 symptoms is rejected, so a
  credential or a cluster dump cannot ride along.
- **`variantChoice` is honored only under `practice`,** and `clockMode` never changes the grade.
- **A room message with a `statusUpdate` is a status page post.** Its `body` is the update's text.
- **Times are milliseconds since the Unix epoch,** except the RFC 3339 `startsAt` and `endsAt` that
  Alertmanager sends.
