# AIR coding workspace

AIR now supports reviewing an explicitly selected source file, in addition to
the existing code-generation and local document workspace. This is not a
general-purpose autonomous IDE or unrestricted phone agent.

1. Sign in to AIR. Under Settings → Tools, enable online model answers and
   AIR Agent. This requires a configured VEYLQON model and connectivity; AIR
   never pretends the hosted model is available when it is not.
2. On Tools, open the Documents workspace. Select one source file using the
   Android file picker, copy an existing AIR code draft, or type code into the
   editor. The current local text is the only source AIR can review.
3. Write a natural-language source request, such as “Explain how this function
   works” or “Make this function check for an empty input”. Choose explanation
   or code changes. Review the exact source and request in the confirmation
   dialog before sending them. Cancel to keep all content local.
4. An explanation does not change the source. A code-change response is a
   proposed complete replacement for the same source filename/language, not
   an arbitrary patch. Review the full exact original and replacement and
   the deterministic change view. A model cannot provide extra file edits or
   execute a tool from this request.
5. Accept the reviewed replacement into the editor only if you agree with
   it. This never alters the imported file. Save a new document via the
   Android system picker as a separately reviewed action.
6. Optionally, with the existing explicit isolated Python permission and
   execution host configured, review and run the exact current Python text
   once. AIR displays captured status, exit code and output. It will not
   automatically execute or retry; no unrestricted shell, project file
   access, network, or persistent files are provided to the code. Managed
   Cloudflare inference alone does not supply this separate Python host.

Supported source review types are `.py`, `.js`, `.ts`, `.html`, `.css`,
`.java`, `.kt`, `.c`, `.cpp`, `.rs`, `.sql`, `.json`, `.md`, `.txt`,
`.go`, and `.sh`, with a simple filename and maximum 4,800 characters. Other
formats may still be available in the existing local editor. Break larger
files into smaller independently reviewed excerpts; the model only sees the
selected text and request (up to 1,200 characters), not the rest of a project,
conversation history, other files, selected directory, source repository,
account credentials or phone data.

Do not send private or confidential code, credentials, access tokens, private
keys or personal information. A conservative local/server validation rejects
some recognizable secret patterns and private filenames before sending; it
cannot recognize every secret and is not a substitute for checking the exact
text. Approved requests go to the configured online model service. The local
workspace and review remain in memory only; switching accounts, leaving the
workspace or leaving AIR cancels/clears pending operations according to the
existing workspace lifecycle. Revoking online agent permission cancels
ongoing requests and hides model results. A failed or invalid response does
not change editor contents. No general coding correctness, model quality,
physical Android file-provider behavior or deployment is asserted by source
tests.

## Company-owned development

The company CLI is a separate local workflow described in
[VEYLQON-AIR-COMPANY-DEV.md](VEYLQON-AIR-COMPANY-DEV.md). The public AIR coding
workspace has no access to it. Company review now includes exact selected and
changed paths, patch SHA-256, complete diff, fixed test scope, focused-test
receipt status and export status. Full digest approvals still gate isolated
testing and then a separate private patch export. The CLI rechecks the clean
current owner-controlled main before recording a passing receipt or exporting
a patch. It cannot self-modify, push, sign, deploy or install updates. Full
CI, signed builds and actual device tests still require explicit release
management.

## Verification

The focused tests exercise the real coding workspace UI via mocked native
picker/model interfaces, the client/server request and response protocols,
and the company CLI's existing fixture. They verify that refusing the source
review sends nothing, a proposed change is not applied to the editor
automatically, accepting it does not export or execute, stale/revoked
permission cancels responses, and mismatched model file/tool output is
rejected. Tests use synthetic source and mocked providers, not live model
inference. Real-device and inference-host validation are still necessary.
