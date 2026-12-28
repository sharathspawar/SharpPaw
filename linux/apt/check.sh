#!/bin/sh
# May this .deb be signed? linux/apt/check.sh TAG FILE
# Ends with 0 for yes. Anything else stops the apt page from being published.
#
# 1. Is the file's name in known.sha256? Those releases are older than the proof of
#    origin, so the checksum must match. If it does not, the answer is no.
# 2. Otherwise GitHub must have proof that release.yml built this file from this tag:
#    gh attestation verify, with --repo, --signer-workflow and --source-ref.
#
# test/apt/check.sh tries every case.
set -eu
echo "linux/apt/check.sh is not written yet, so nothing gets signed." >&2
exit 1
