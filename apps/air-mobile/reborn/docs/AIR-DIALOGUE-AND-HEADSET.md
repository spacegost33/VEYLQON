# AIR contextual voice and text sessions

The local model receives recent successful local question/answer exchanges, bounded to 900 characters including the complete current question. Command execution, notification text, files and tool results are excluded. Offline history is never sent to cloud. The optional "Include recent cloud answer history (text only)" switch requires cloud answers enabled and separate consent. Only previous cloud answer exchanges collected while enabled are included, bounded to 1200 characters; tool/agent execution and its outputs are not included. Clearing conversation, signing out or disabling cloud clears in-memory history. No history is persisted by this feature.

Experimental interruption: enable the wired-headset spoken interrupt option and connect wired/USB headphones on Android 12+. During neural playback, a separate on-device recognition pass listens only for the exact phrase "AIR interrupt" or "Hey AIR, interrupt." It can cancel playback and return to listening, but never executes a request or passes a confirmation. It is disabled for speaker output, when the utterance itself contains the phrase, if the phone is locked, or on unsupported devices. The existing interrupt button works independently. Device recognition availability and audio routing vary, so this is not a guaranteed full-duplex conversation; the rest of the conversation is turn-based. No microphone audio is sent to cloud, and no new provider or new paid service is used.

Physical acceptance:
- Verify offline follow-up "What is a binary search?" then "Give a short example" after local model installed.
- Enable cloud answers but leave context off; then explicitly enable context and ask two related cloud answer questions. Check data boundaries and clear history.
- Plug wired headphones, enable experimental interrupt, start a long response, say "AIR interrupt"; verify playback actually stops and AIR waits for new speech. Confirm other words or approval phrases during playback do not execute.
- Test unplugging and lock screen; repeat with three responses and recheck ordinary voice reliability. If audio recognition fails, use the interrupt button.
