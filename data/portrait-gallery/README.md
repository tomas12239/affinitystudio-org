# Homepage gallery selection

## Current rules

Only two groups remain. Default is the original 26-image public inspiration gallery; Western is eight adult female concept portraits. The two rejected vintage bikini images are not selected.

Server precedence:
1. Trusted Cloudflare IP country in JP, KR, CN, HK, MO, TW, SG, US, GB, BG, BE, AE, BR or IN => default.
2. Otherwise, including missing IP country, a browser IANA time zone matching one of those regions => default. Legacy aliases are canonicalized; all US state time zones are covered. Shared UTC offsets do not imply a country match.
3. Otherwise, any Chinese (`zh`, `zh-*` or legacy `zh_*`, including simplified/traditional script tags) entry anywhere in the browser language list => default. Bulgarian, any of India's 22 scheduled languages (`as`, `bn`, `brx`, `doi`, `gu`, `hi`, `kn`, `ks`, `kok`, `mai`, `ml`, `mni`, `mr`, `ne`, `or`, `pa`, `sa`, `sat`, `sd`, `ta`, `te`, `ur`), or an explicit locale region US, SG, GB, BG, BE, AE, BR or IN also selects default. Order does not matter. Japanese and Korean languages alone do not select default.
   India matches `Asia/Kolkata` and its canonicalized `Asia/Calcutta` alias, not every time zone sharing UTC+05:30. Indian language matches apply even with a non-Indian region; generic English alone does not match. Language scope: [India Ministry of Home Affairs, Eighth Schedule](https://www.mha.gov.in/sites/default/files/EighthSchedule_19052017.pdf).
4. Otherwise => Western. The verified signed-in account `ruijiehua@gmail.com` continues to override these restrictions.

The initial server-rendered gallery is the original default gallery, preserving crawlable content and avoiding an initial Western flash. The browser sends time zone and all languages to a Server Action. The server reads edge country metadata and returns the selected rendered gallery. Request failure or disabled JavaScript leaves the original gallery. No preview query parameter can override the policy.

The matching lists, selection rules and portrait catalog remain server-only. Browser hints can be modified by visitors; public images and cross-region behavior are observable. This is presentation selection, not a tamper-proof access restriction. Homepage responses bypass shared caches.

## Assets

`assets.json` contains regional presentation metadata; `provenance.json` records original prompts, licenses and hashes. Rejected stock records remain archived but are not used. Original-gallery paths were checked against live HTML on 2026-10-13: all 26 matched. Remote main was fetched at 4808996b43edf593a43190c2e1f7e439443d0176. Exact deployed commit verification was unavailable (Cloudflare authentication error 10000).

## Validation

Final rule-only Playwright spec: 4/4 passed, including all target countries, time-zone aliases, language-list ordering, fallback, metadata allowlist and provenance. This runs without starting or building the website. UI specs have been updated for the new browser-hint flow but have not been rerun, following the user's instruction not to compile locally.

Earlier version: 16 gallery checks and typecheck passed. Earlier full QA stopped after 39 passes at the pre-existing /background-remover/ 404 (missing Add images button); 336 tests did not run. These earlier results do not validate the final Server Action UI integration.

No manual production deployment is performed. Pushing main may trigger the repository's configured deployment pipeline.
