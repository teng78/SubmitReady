# HTTP API

Interactive OpenAPI documentation is available at `http://localhost:8000/docs` during backend-only
development and through the deployed API path when exposed by the chosen proxy configuration.

All failures use this envelope:

```json
{"error":{"code":"UNSAFE_PATH","message":"Archive path is unsafe","details":{},"request_id":"..."}}
```

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Liveness and version information |
| GET | `/api/rewrite/formats` | Accepted file extensions and upload limit in bytes |
| POST | `/api/rewrite` | Validate one upload and return the original attachment in preview mode |
| GET | `/api/rules` | List built-in and imported rules |
| POST | `/api/rules` | Upload and strictly validate a YAML rule |
| GET | `/api/rules/template` | Download a schema-version-1 template |
| POST | `/api/runs` | Multipart upload (`project`, `rule_id`) and create a run |
| GET | `/api/runs` | List history, newest first |
| GET | `/api/runs/{id}` | Get run stage/status metadata |
| DELETE | `/api/runs/{id}` | Delete history and attempt workspace cleanup |
| GET | `/api/runs/{id}/report` | Get the structured report |
| GET | `/api/runs/{id}/export.json` | Download JSON report |
| GET | `/api/runs/{id}/export.md` | Download Markdown report |
| POST | `/api/runs/{id}/explanation` | Request one auxiliary explanation |

## CodeShift preview

`GET /api/rewrite/formats` returns `extensions` (lowercase suffixes including dots) and `max_bytes`. The default limit is 20 MiB.

`POST /api/rewrite` accepts multipart form data.

| Field | Values | Default |
|---|---|---|
| `file` | Single source file or standard ZIP | Required |
| `strength` | `light`, `standard`, `deep` | `standard` |
| `naming` | Boolean | `true` |
| `comments` | Boolean | `true` |
| `structure` | Boolean | `false` |

The preview validates these settings without applying edits. No code is run, no model is contacted and no report or project workspace is saved. ZIP validation checks paths, duplicates, regular files, compression method (store or Deflate), CRCs, entry count and declared expanded size. Nested ZIPs remain opaque. Counts use file extensions and a text sample, without parsing syntax.

A successful response is a byte-for-byte copy of the upload with `Content-Disposition: attachment` and the percent-encoded UTF-8 basename. The MIME type is `application/zip` for archives and `application/octet-stream` otherwise. Headers include `X-Rewrite-Mode: preview`, `X-Code-Files` (number of recognized nonempty source files), and `Cache-Control: no-store`. Expect 400 for broken or unsafe ZIPs, 413 for size or count limits and 422 for unsupported inputs, invalid options or missing code.

```bash
curl -f -F file=@example.cpp -F strength=standard http://127.0.0.1:8000/api/rewrite -o preview.cpp
```

## Original submission checks

The `/api/runs` upload must be a ZIP and defaults to a 20 MiB request limit. Rule commands cannot be supplied in
the run request; only an already validated `rule_id` is accepted. IDs are UUIDs. A repeated ZIP creates
a new ID while retaining its content hash for comparison.

Expected status codes: 200 for reads/exports, 201 or 202 for creation, 204 for deletion, 400 for invalid
ZIP, 404 for missing resources, 409 for conflicting rule IDs/run state, 413 for request limits, 422 for
schema validation, and 500 for a redacted internal error.
