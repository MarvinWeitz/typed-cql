# Security Policy

## Supported Versions

Only the latest release of typed-cql (the npm package `@cbs-consulting/typed-cql`) receives
security fixes. Upgrade to it before you report a problem.

| Version | Supported |
| ------- | --------- |
| 0.1.x   | Yes       |
| < 0.1   | No        |

## Reporting a Vulnerability

Do not open a public issue for a security problem. Report it privately in one of these ways:

- Through [GitHub private vulnerability reporting](https://github.com/cbs-consulting/typed-cql/security/advisories/new).
- By email to [cp_opensource@cbs-consulting.de](mailto:cp_opensource@cbs-consulting.de),
  with [administrator@cbs-consulting.de](mailto:administrator@cbs-consulting.de) in copy.

Describe the problem, the affected version and the steps to reproduce it. If you know of a fix or
a workaround, add it as well.

We confirm that we received your report within five working days and keep you informed while we
work on a fix. Once the fix is released we publish a security advisory and credit you, unless you
would rather stay anonymous.

## Scope

This policy covers the `TypedCQL` class and the types the package exports. Examples of what is in
scope:

- A query that typed-cql builds differently from what its options say, for example a filter that is
  dropped or widened, so that more rows are read, changed or deleted than requested.
- A query routed through a service (the second constructor argument) that reaches the database
  without passing the service's handlers and authorization checks.
- Input in where objects or entries that typed-cql turns into SQL instead of passing it to CAP as a
  value.

typed-cql builds CQL and hands it to `@sap/cds`. How CAP and the database driver run that query,
and authorization of the service itself, belong with SAP CAP. Queries on `cds.db` bypass service
authorization by design.
