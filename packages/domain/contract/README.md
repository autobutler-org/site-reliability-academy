# The wire contract

The schemas for everything that crosses the wire between this site and `graupel-api`: requests,
responses and the errors the API returns. #88 fills this directory.

`graupel-api` keeps a byte-for-byte copy of this directory and its CI fails when the copy differs
from the commit it pins, so:

- A file here imports only from this directory and from Zod.
- A contract change starts here, in a pull request to this repository.

[ADR 0001](../../../docs/decisions/0001-architecture-and-functional-conventions.md), decision 3,
is the record.
