# Secret scanning (Q-SE-11)

Two layers keep credentials out of the repo:

| Layer | Where | Catches |
|---|---|---|
| gitleaks in CI | `secret-scan` job in [ci.yml](../../../.github/workflows/ci.yml), config in [.gitleaks.toml](../../../.gitleaks.toml) | Any secret in the full git history, on every PR and push to `main`. The run fails and uploads a redacted report. |
| GitHub push protection | Repository settings (owner action, below) | A supported secret in a push, before it ever lands on GitHub. |

## Owner action: turn on push protection

Needs repository admin. Free on public repositories.

1. On GitHub, open the repository and click **Settings**.
2. In the sidebar, under **Security and quality**, click **Advanced Security**.
3. If **Secret Protection** is not on, click **Enable** next to it.
4. In the **Secret Protection** section, click **Enable** next to **Push protection**.

Steps from GitHub's docs, checked 2026-11-30:
[Enabling push protection for your repository](https://docs.github.com/en/code-security/secret-scanning/enabling-secret-scanning-features/enabling-push-protection-for-your-repository).

After that, a push containing a recognised secret is refused. A contributor can
bypass it with a stated reason; GitHub then raises an alert for the owner.

## When gitleaks fails

1. Open the `gitleaks-report` artifact on the failed run. Values are redacted.
2. If it is a real secret: rotate it first, then remove it from history. Deleting
   it in a new commit is not enough; the old commit still holds it.
3. If it is a false positive (a made-up test value): add an `[[allowlists]]`
   entry to `.gitleaks.toml` that matches that exact value, limited to the
   files it lives in, with a description saying why it is safe. Never
   allowlist a whole directory or rule.

To run the same scan locally, download the pinned release (version and sha256
in the `secret-scan` job), verify the checksum, and run from the repo root:

```sh
gitleaks git . --config .gitleaks.toml --redact
```
