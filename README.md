# X Country Allowlist

A Chrome extension (Manifest V3) that filters posts on [x.com](https://x.com) and [twitter.com](https://twitter.com) using the country or region X shows in **About this account** (“Account based in …”). You keep an allowlist. Posts from other places are collapsed or hidden. Nothing is sent to any server except X itself.

Filtering is **off** after install. Checking at least one country turns it on. The switch can turn it off again, and that choice stays off until you turn it back on.

## Install

1. Clone or download this repository.
2. Open `chrome://extensions`.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and choose this folder (the one that contains `manifest.json`).
5. Open the extension’s options and check the countries or regions you want to keep seeing. That turns filtering on.
6. Reload x.com. The toolbar popup lists recent lookups (handle, country, and status) when a post stays up.

Chrome 111 or newer is required. The extension uses a `MAIN`-world content script, which that version introduced.

To run the logic tests: `npm test` (Node 18 or newer). No packages are installed.

## How country data is obtained

X does not put “Account based in” on ordinary timeline responses. It comes from the **AboutAccountQuery** GraphQL call behind the About this account panel:

`about_profile.account_based_in` on `data.user_result_by_screen_name.result`, for example `"United States"`, `"Viet Nam"`, or a region such as `"Europe"` or `"South Asia"`.

The extension learns that value in two ways, both inside the browser:

1. **Passive.** A `MAIN`-world script wraps `fetch` and `XMLHttpRequest` before X’s scripts run. It only reads responses whose URL is `AboutAccountQuery`, `UserByScreenName`, or `UserByRestId`. Timeline payloads are not parsed. When a body contains `account_based_in`, the handle and country are cached.
2. **Active, rate-limited.** For a visible post whose author is not cached, the isolated content script asks the page script to call AboutAccountQuery with the page’s own `fetch`, so the request uses the logged-in session (`ct0` CSRF cookie and X’s authorization header when one has been observed). Lookups ask for English (`x-twitter-client-language: en`).

X addresses that query with a persisted id that changes when X redeploys. The extension prefers an id it has already seen in X’s own traffic. On the rebuilt x.com client (`data-app-version` on the page) it then tries the newest known id on `api.x.com` before the classic `x.com/i/api` ids. A wrong id, a generic HTTP error, or a network failure tries the next candidate instead of stopping. A missing Relay variable or `features` argument is retried once. At most eight requests are used for one author. X allows 50 AboutAccountQuery calls per 15 minutes, and X's own About this account page draws on the same allowance. The extension reads X's `x-rate-limit-remaining` and `x-rate-limit-reset` headers and pauses lookups once 10 are left, until X's window resets, so About pages keep loading. The pause is saved in `chrome.storage.local`, so every x.com tab and the next page load respect it, and X's own About-page requests update it too. A 429 waits for that reset too, or backs off exponentially (20 seconds, doubling, capped at 10 minutes) when X sends no reset time. Without headers, the fallback cap is 40 lookups per 15 minutes, at least 250ms apart.

Results are cached per username in `chrome.storage.local`:

| Result | How long it is kept |
| --- | --- |
| Known country or region | 30 days |
| X replied, but no country | 7 days |
| Lookup failed | 20 seconds |

The allowlist, on/off switch, hide-versus-collapse, and the unknown-country setting live in `chrome.storage.sync`.

### Allowlist names

The checkboxes use the English labels X returns, including region labels (`Europe`, `South Asia`, `East Asia & Pacific`, `Eastern Europe (Non-EU)`, and the other coarse labels X has shown). A region does **not** include its member countries: allowing Europe does not allow Germany.

Aliases are folded onto those labels before the comparison. `USA`, `US`, and `U.S.A.` match United States. `Turkey`, `Turkiye`, and `Türkiye` match Türkiye. `Vietnam` matches Viet Nam. `UK` matches United Kingdom. A label X returns that is not in the built-in list shows up under **Other labels seen on X** so you can allow it by the exact string.

## What gets filtered

On the home timeline, replies, search, and notifications, each post is matched to its author link. Posts inside a quote are left to the outer post.

- **Collapse** (default) leaves a one-line placeholder: `hidden: account based in Germany — show`. Click it to show that post.
- **Hide** removes the post’s row. There is no per-post Show in that mode; switch back to Collapse or turn filtering off.
- **Unknown country** defaults to **allow**. A lookup that fails (logged out, rate limit, old query id, extension error) always leaves the post visible, even if unknown countries are set to filter.
- While a lookup is still in flight the post stays visible, for the same reason.

The toolbar popup turns filtering on or off, shows how many posts are hidden on the current page, and lists the last lookups with the handle, the country X returned, and a status (`ok`, `auth`, `bad-query`, `error`, and so on). The same list is on the options page. The badge shows the hidden count. `auth`, `bad-query`, and `error` leave the post visible.

A `MutationObserver` watches posts added by infinite scroll. If the author cannot be read, the post is left alone.

## Limitations

- You need to be logged in to X. Logged-out sessions have no `ct0` cookie, so lookups are skipped and posts stay visible.
- “Account based in” is X’s estimate from how the account connects, not a nationality and not the location written on the profile. X says it can be wrong, delayed, or affected by a VPN. Some accounts, including some government accounts, have no value. The owner can choose a region instead of a country.
- If X’s interface is not English, a response X itself requested can come back in that language. Active lookups ask for English. A label that does not match the list can still be allowed from **Other labels seen on X**.
- The AboutAccountQuery id and JSON shape belong to X and change without notice. When every known id fails, posts stay visible. The popup’s recent lookups show the HTTP status instead of failing silently.
- The hook only sees `fetch` / XHR that go through the page’s `window.fetch` and `XMLHttpRequest` after the extension loads. A client that bypasses both will not be observed; active lookups still run.
- X’s DOM changes often. The filter reads the author from the avatar (`data-post-avatar` and `img[alt="@handle"]`), the classic `User-Name` link, the post’s `data-href` permalink, and other profile links outside the post text. Quote tweets are ignored. When it cannot find an author it does nothing to that post.
- Virtualized timelines reuse rows. Filtering is reapplied when the row changes. A post can appear briefly before its country is known.
- Notifications that name several people use the first handle. Quote posts are judged by the outer author, not the quoted account. A repost is judged by the author in the post header.
- Collapse and hide are done with CSS on the existing node so React is not asked to reconcile deleted children. X’s own height cache can leave a small gap or overlap until you scroll.
- The extension does not run in the X mobile or desktop apps, only on x.com and twitter.com in Chrome.
- An empty allowlist with filtering turned on filters every account whose country is known. The options page warns about that. Saving a country turns filtering on. Turning the switch off keeps the allowlist but shows every post, including after you reload.
- This is not a security boundary. The page can see the in-page message channel. The extension does not collect data for anyone else.

## Development

```bash
npm test
node scripts/generate-icons.js
```

Icons are already in `icons/`. The generator rewrites them if you want to change the mark. Logic that decides allow / collapse / cache / alias / rate limit lives in `src/` and is what the tests cover. The content scripts fail open around that logic: any throw leaves the post on screen.
