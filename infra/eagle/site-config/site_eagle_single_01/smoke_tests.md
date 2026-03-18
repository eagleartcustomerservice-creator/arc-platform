# Eagle Site Smoke Tests (v1)

1. Verify folder permissions (`/eagle/hot/*/inbound` writable only by service account).
2. Validate manifest signature verification using the configured public key.
3. Submit a dummy AQ job package and confirm routing to the correct RIP queue and class.
4. Confirm SOL manifest dropped into AQ queue is rejected.
5. Confirm spool hash is captured and linked to stage artifacts.
6. Confirm QC gate record is created when QC is required.
7. Confirm hourly integrity sweep flags required-QC jobs that lack a QC record.
