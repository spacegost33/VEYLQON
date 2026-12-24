# AIR document workspace (local)
The signed-in AIR Tools tab can mount a private scratch editor. The native module is Android only; it requests **no storage permissions**. Android's Storage Access Framework controls which document to open or create. The app does not scan folders, access arbitrary filesystem paths, accept an arbitrary URI from JavaScript, store a URI grant, upload text, use a model, execute a file, or modify code. Users choose the output location themselves.

- Open one user-selected UTF-8 plain-text, Markdown, CSV, JSON, or supported code-sample file, with a 32 KiB cap (actual bytes, not characters). Rename or edit a local copy without writing the imported file. Unsupported extensions, malformed UTF-8, selected control characters, unknown provider responses and oversize streams are rejected. Generic MIME-coded files still require a supported extension and valid content.
- A plain filename (supported extension, no path) and exact reviewed text can be written through Android's Create Document picker. The user sees filename and byte count, then chooses the location. A provider may adjust the suggested filename, may sync a deliberately selected document, and may leave an empty/partial file if I/O fails after creation. Cancellation prevents new actions but cannot undo external writes already underway.
- Import a latest generated AIR code draft only with an explicit copy button. It is never run. New drafts replace unsaved editor content only after a confirmation. No content is added to AIR conversation history or sent to a hosted model.
- While a single system picker is open, AIR permits its expected foreground handoff. Back in AIR, cancellation and account changes invalidate its result. The workspace is cleared on unmount, sign-out/account change and when later leaving AIR except for this picker handoff. No disk cache or persistence by AIR.
- The Android provider can be slow or unavailable; cancel safely, and wait for a busy provider or restart AIR. No unlimited I/O workers. Read/write requests require an active signed-in account and unlocked device. URI transfers are single document only.

## Integration
Add `"./with-document-workspace.js"` to standalone `app.json` plugins; the plugin registers `AirDocumentWorkspacePackage` and copies the two Kotlin files, adding no manifest permissions.
In AIR `App.js`, import `AirDocumentWorkspace from './src/air-document-workspace'` and mount the component in Tools:

```jsx
<AirDocumentWorkspace key={account} account={account}
  disabled={busy||speaking||diag.ownerTest!==false}
  suggestedDraft={artifact}/>
```

Optionally mount it in Session while a code artifact exists, **not simultaneously** in both tabs, if you want direct saving of model-produced code drafts. It still requires review and Android's picker. If the App.js test harness replaces module imports, add a document workspace stub to the harness.

## Validation
After the APK is built, test on an unlocked Android device: open UTF-8 notes, Kannada/Hindi text, Markdown, CSV, code; reject binary or >32 KiB files; edit and save as a separate file; verify original stays unchanged; close or cancel both pickers; revoke account/leave the app during a picker; test on a second account; decline save review; verify no unexpected storage permissions and no model upload.

Unit tests cover filename/UTF-8 bounds, stale account results, Android picker handoff, explicit review, actual React UI entry point (mocked Android native calls) and config plugin registration/no new permissions. Kotlin policy is also independently JVM-testable. Android OEM picker behavior, physical-device timing and provider behavior require a signed APK and manual device validation.
