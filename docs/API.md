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
| POST | `/api/rewrite` | Rewrite supported sources and return a same-format attachment |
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

## CodeShift source rewriting

`GET /api/rewrite/formats` lists `extensions` accepted for upload, the `rewritable` subset, `max_bytes` (20 MiB by default) and `max_source_bytes` (512 KiB). The catalog includes two additional fields.

- `languages` provides `name`, `extensions`, `example` (UTF-8 source text), a `refactors` array of supported structural rule IDs, and boolean `formatting` and `naming` capabilities for each source group. All groups support comment editing. The first extension is the suggested example suffix. The union of these groups equals `rewritable`.
- `filenames` maps lowercase special basenames to their parser extensions, including `makefile` to `.mk` and `cmakelists.txt` to `.cmake`. This lookup precedes case-insensitive extension matching for both single uploads and ZIP members.

The [catalog](../backend/app/services/source_languages.py) has 105 groups and 200 distinct source extensions. All 105 support comment processing, 57 also support spacing rules and 13 support conservative local identifier changes and language-specific structural rules. Unsupported options are ignored per file. Assembly files with `.s` and `.asm` extensions are accepted for passthrough. The server loads bundled parsers on demand without fetching grammars at request time.

`POST /api/rewrite` accepts a multipart form.

| Field | Values | Default |
|---|---|---|
| `file` | One source or standard ZIP | Required |
| `strength` | `light`, `standard`, `deep` | `standard` |
| `naming` | Boolean, ignored for light | `true` |
| `formatting` | Boolean | `true` |
| `refactors` | `off`, `all` or a comma-separated list of rule IDs | `off` |
| `comment_mode` | `keep`, `shorten`, `remove` | `shorten` |

The web client enables applicable structural rules by default. API clients opt in. Unknown rule IDs return 422. Each file uses the intersection of the requested IDs, the language catalog and the selected strength.

- Light skips structural edits.
- Standard enables `inline` (direct return), `boolean` (boolean returns), `range` (default Python range arguments), `update` (loop counter updates), `slice` (contiguous descending Verilog input slices) and `repeat` (repeated concatenation).
- Deep additionally enables `choice` (conditional returns), `guards` (nested conditions) and `collect` (Python list comprehension).

Each source is limited to 96 non-overlapping structural edits. An edit that combines several statements is counted once. For example, `collect` may also omit default arguments if `range` is enabled. The service reparses the result and checks replacement boundaries and unchanged tokens before applying style edits. A failed check returns the original source. These checks cannot establish semantic equivalence.

Legacy booleans `comments` (shorten/keep) and `structure` (formatting) apply only if the corresponding new field is absent. Shorten drops a standalone comment line when it restates a recognized adjacent statement, and strips template prefixes from other eligible comments. It preserves line positions for recognized source-location constructs. Remove applies to ordinary comments. The service keeps recognized notices and tool directives. Uploaded code is never run by this endpoint.

The response uses `Content-Disposition: attachment` with the UTF-8 basename, `Cache-Control: no-store` and either `application/zip` or `application/octet-stream`. All files retain their original names. Treat the body as binary.

| Response header | Meaning |
|---|---|
| `X-Rewrite-Mode` | `rules` |
| `X-Output-Size` | Exact number of output bytes |
| `X-Code-Files` | Recognized nonempty source files |
| `X-Changed-Files`, `X-Skipped-Files` | Modified files and files passed through without processing. Subtract both from the total for files checked with no changes. |
| `X-Renamed-Symbols`, `X-Edited-Comments`, `X-Spacing-Edits` | Counts of applied edits, aggregated for ZIP |
| `X-Refactor-Counts` | JSON object mapping applied rule IDs to counts, aggregated across ZIP entries. Empty object if none. |
| `X-Refactor-Lines` | JSON array of pairs such as `[[3,"inline"],[9,"choice"]]` using 1-based start lines in the input. Empty array for ZIP. |
| `X-Rewrite-Reason` | Single-file fallback reason, if any. Values include `unsupported`, `limit`, `encoding`, `directive`, `syntax` and `validation`. |
| `X-Removed-Lines` | Original 1-based line numbers removed entirely, comma-separated. Limited to the first 301 deletions for the 300-row preview. Empty for ZIP responses. |
| `X-Source-Encoding` | Detected encoding for single-file comparison when available |

The parser limits tree size, depth and parse time. Each archive has a processing budget of 200 sources and 4 MiB of source bytes. Nested archives and assets pass through. Broken, encrypted, unsafe, duplicate or unsupported ZIP members fail the upload with 400. Upload, entry count and expanded-size limit failures return 413. Invalid settings and missing source files return 422.

```bash
curl -f -F file=@example.cpp -F strength=deep -F refactors=all -F comment_mode=shorten http://127.0.0.1:8000/api/rewrite -o edited.cpp
```

## Original submission checks

The `/api/runs` upload must be a ZIP and defaults to a 20 MiB request limit. Rule commands cannot be supplied in
the run request; only an already validated `rule_id` is accepted. IDs are UUIDs. A repeated ZIP creates
a new ID while retaining its content hash for comparison.

Expected status codes: 200 for reads/exports, 201 or 202 for creation, 204 for deletion, 400 for invalid
ZIP, 404 for missing resources, 409 for conflicting rule IDs/run state, 413 for request limits, 422 for
schema validation, and 500 for a redacted internal error.
