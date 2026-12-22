# Life OS Agent
Open the signed-in NOVA AI web overview. In Life OS Agent, choose a configured provider, consent, and enter one request, such as “Add a high priority task to revise module 3” or “Remind me tomorrow at 7 pm to revise module 3.” Select Draft in Life OS, review and edit the result, then select Create in the existing record editor. Closing the editor does not save the draft. Saved items appear in Task Matrix or Reminders & alarms. Alerts use existing Life OS notification settings; this change does not enable push notifications.

The planner sends only the request text and the account time zone/current local clock to the selected external AI provider. The draft endpoint does not write records or retrieve existing Life OS records for the model. Provider output is restricted to one task, one reminder, or a clarification. Review the interpreted date, time zone and repeat settings before saving.

No migration or new dependency is required. The backend serving the site must have an existing supported provider's key and model configured, for example GEMINI_API_KEY and GEMINI_MODEL. Keep provider keys in backend secrets only. Native apps, production deployments, account recovery, and branding are outside this change.

Verification: run `npm run build` and `npm test`. The automated tests mock the provider. On a preview deployment, also verify one real provider draft and one saved reminder using a test account before promoting to production.
