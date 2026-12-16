# Protect audit checkpoint archive

The Guard's encrypted log and its archive serve different purposes. The archive stores signed checkpoint counts and hashes, and the Guard uses them to validate its local encrypted log. Set up a dedicated archive directory per institution and audit context on a POSIX filesystem supporting hard links and directory sync. Run the publisher under a separate operating-system identity, give the Guard and attestation process a read-only mount, and keep publisher configuration and public-key trust files under independent administration. Mount the asset-signing and evidence-signing keys only in their respective custodians.

## Configure and publish

The Guard accepts `auditEncryption.checkpointArchive` in place of `checkpointPath`. Set the same archive directory and trust configuration in the publisher's separate configuration. Use different absolute paths when the writable and read-only mounts differ.

```json
{
  "context": "institution-test",
  "archive": {
    "directory": "/var/lib/protect-checkpoints/institution-test",
    "keys": [{
      "ed25519PublicKey": "/etc/checkpoint-trust/ed25519.pub.pem",
      "mlDsa65PublicKey": "/etc/checkpoint-trust/ml-dsa-65.pub.pem",
      "status": "active"
    }]
  }
}
```

Deploy the `archive` object under `auditEncryption.checkpointArchive` in the Guard and use `auditEncryption.context` equal to the publisher's `context`. The writer can use the Guard's existing `managedEvidenceSigner` for the `audit-checkpoint-extension` purpose. The publisher receives the signed extension and public keys. Limit its access to the archive volume and its trust files.

```sh
# Run with read access to the encrypted log, archive, evidence configuration, and broker socket.
node tools/presign-guard/audit-tool.ts attest-extension /etc/noshashi/guard.json > new-checkpoint.json

# Transfer the envelope through the approved channel and run as the independent publisher.
node tools/presign-guard/checkpoint-tool.ts publish /etc/checkpoint-archive.json new-checkpoint.json
node tools/presign-guard/checkpoint-tool.ts latest /etc/checkpoint-archive.json
```

The attester reads the entire encrypted log and verifies it through the current archived checkpoint before signing the predecessor and new checkpoint. Run the attester after a log advance. If another publication wins the same generation, re-read and attest against the newer head. The publisher validates both signatures, rejects a different predecessor or context, and uses an exclusive atomic link to allocate the next generation. It synchronizes each accepted file and its directory. Retrying the latest accepted extension is safe. A process interrupted before publication can leave a `.pending-` file. Keep generation files in the archive and remove abandoned staging files under the publisher's normal maintenance procedure.

## Retention and recovery

- After the first publication, set `minimumCheckpoint` in independently managed reader and publisher configuration to a retained checkpoint returned by `latest`. Pin later checkpoints according to the required rollback window. The pinned value is an audit-checkpoint object with `schema`, `context`, `count` and `headHash`. A missing mount, unexpected gap, invalid signature, or archive without that pinned checkpoint withholds Guard startup. Before the first publication the initial anchor is the empty log.
- To rotate trust, register the replacement pair as `active` and move the prior pair to `retired`. A retired pair can verify existing generations and idempotent retries. `revokedKeyIds` invalidates evidence using a revoked fingerprint. Revocation can halt archive verification. Prepare a recovery ceremony with independent review and retained records before changing the trusted history.
- Preserve generation files and the independently pinned checkpoint set in provider- or institution-enforced retention storage. The local publisher gives append-only application behavior. A privileged filesystem operator can alter underlying files, and independent retention and pinning are required to detect a rolled-back tail. Choose the archive cadence and pin update interval around tolerated evidence loss. Measure startup scan time against the expected number of generations.
- During restoration, mount the independently retained archive read-only and restore the encrypted log with the history of its matching keys. The Guard refuses a log shorter than the archived count or a log with a different hash at that count. Preserve old generations when restoring. A synthetic two-container CI smoke verifies tenant credential and watch separation, and a read-only mount exercise verifies startup refusal after simulated audit loss. Verify the architecture again on the institution's actual storage and identity boundaries before a production release.
