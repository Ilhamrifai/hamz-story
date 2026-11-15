Google Flow Skill, version 2.3.0, by Diego Lopez and BRPL (MIT).
Source: https://github.com/DiegoLopez0208/google-flow-skill
Reviewed commit: 9fc3ccdba58326845ceb608c030e8df93d67e1dc

Bang Story includes only the Python runtime, with local security changes:

- A narrow JSON bridge for images and image-to-video; no upstream installer, agent instructions, demo assets or auto-update.
- A dedicated profile per local account name; no dotenv or arbitrary inherited Flow settings.
- API session cookies stay in memory; signed media downloads do not include Google cookies.
- HTTP redirects are refused for API/media requests.
- Chrome sandbox enabled; Safe Browsing is not disabled; browser recordings disabled.
- No automatic resubmission; visible credit quote required and checked against the configured limit.
- Ambiguous reference selection and treating image results as videos are refused.
- Dependency versions and Windows x64/macOS wheel hashes pinned in requirements-win.lock and requirements-mac.lock.
- Navigation pins the UI language with an Indonesian home-button fallback; composer controls and price quotes must be visible.
- The agent panel is closed and Agent mode disabled before configuration; submission refuses a remaining agent composer.
- Model names match exactly; Nano Banana 2.1 is supported. Fixed video settings are verified against the visible summary.
- A closed price popover is reopened for a fresh quote, then closed before submission; ambiguous quotes are refused.
- Frames mode can upload through the project menu; uploads use the visible menu's file chooser instead of an unrelated hidden input.

The original CLI helpers remain for attribution and reuse; Bang Story invokes only bridge.py.
For audit scope, findings, limitations and per-file source hashes, see
docs/audits/google-flow-skill.md in the Bang Story source repository.

- Unsupported fixed video settings have a controlled pre-submission error code.
