# Security checklist

Use this for any pull request that touches input handling, authentication, error responses or logging.

- [ ] Every input from a client, a file or an external service is validated before use.
- [ ] Error responses do not reveal whether a value exists, unless the endpoint is an approved exception (see the registration policy below).
- [ ] Logs contain no password, token, refresh token, email address or full request body.
- [ ] Secrets are read from the environment. None is committed, and no default is used for a required secret.
- [ ] Passwords, once they exist, are hashed with bcrypt in the async form, and compared in constant time.
- [ ] Access tokens are verified for signature, algorithm, expiry and audience before any claim is trusted.
- [ ] A refresh token is single-use. Presenting a used one revokes the whole family of that user.
- [ ] A new endpoint has an explicit decision on whether it is public, and the global guard is not bypassed without `@Public()`.

## Registration policy (decided, not implemented)

Approved policy for public account creation: when the email is already registered, the endpoint answers `202 Accepted` with the same generic body it returns for a new registration, and sends the existing owner a notice instead of revealing the duplicate. Rate limiting applies. Responses must take the same time either way, as far as the implementation can make it.

Current state: `POST /auth/sign-up` answers `409 CONFLICT` and `POST /api/users` answers `409 DUPLICATE_RECORD` for a duplicate email. Changing that is a change to the API contract and needs its own approval and PR. This policy is a mitigation, not a guarantee; response timing can still differ.
