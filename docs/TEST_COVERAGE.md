# Tests

Run `npm test`. There are 80 tests. Every save in them is made up in code, so there are no game files in the project.

| Kind | What it covers |
|---|---|
| Every format, every target | One test per console writes each format, checks it is recognized, opens it and compares. A new format in the registry is tested without extra work. |
| Exact bytes | Clock layouts, byte order, checksums and headers are compared with values worked out by hand from the source code. |
| Limits and damage | Cut, oversized, empty and changed files. A fuzz test changes every format’s output six ways and fails if a reader stops with anything but a clear message. |
| Safety | Zip damage, unsafe names, unpacking limits, unsafe folder names. |
| Reports and batches | Hashes against Node’s own SHA-256, what was left out, no keys in the report, problems listed. |

## What was checked, and how

| Level | Formats |
|---|---|
| Made-up saves (automatic) | 174 |
| Real files, compared during development, not in the project | 62 |
| Another tool’s published data | 1 (The reader unpacks mymc+’s own test save to the exact original. The packer gives the same bytes as mymc+ on its short sample.) |
| Loaded in an emulator | 0 |
| Loaded on a console | 0 |
