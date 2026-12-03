# Maintenance

This tool talks to instagram.com the way instagram.com's own web page does, with private
endpoints and values copied from it. Instagram changes them without notice, usually in one of
two ways, and the fix is different for each:

- **Instagram is limiting the account** (HTTP 429, `feedback_required`, "Please wait a few
  minutes", `checkpoint`). Nothing is broken. Wait (10 minutes or more), scan or unfollow less
  at a time, raise the pauses in Settings. Retrying straight away makes it last longer.
- **Instagram changed something** (404, its HTML page instead of JSON, a field or pattern that
  is no longer there, a Bloks error). Waiting does not help: one of the values below has to be
  read again from instagram.com and updated.

The code keeps the two apart everywhere: `InstagramError.failure` is `"limited"` or
`"changed"` (also `"incomplete"`, `"network"` and `"session"`), each error names the piece that failed
(`followers list`, `Bloks version`, `hidden-story list`…) and the console line includes the
start of Instagram's answer.

A third case is specific to Close Friends and hidden story: **the list came back empty or
shorter than the answer says** (`"incomplete"`). The scan then leaves those flags *unknown*
and their filters stay off, instead of claiming that nobody is a Close Friend. If you really
have nobody in one of those lists, that is expected; otherwise treat it like "changed".

## When something stops working

1. Open the tool on instagram.com, go to **Settings > Connection with Instagram** and press
   **Check**. It is read-only: it reads one page of each list and the settings screen, nothing else.
   Each line says *OK*, *Limited*, *Changed*, *Incomplete*, *No answer* or *Not logged in*.
2. If anything says **Limited**, stop and come back later. Nothing to fix.
3. If something says **Changed**, press **Copy report**. It names the piece and has the start of
   Instagram's answer (never your session tokens). Find that piece in the table below.
4. Open instagram.com in a normal tab, DevTools (F12) > Network, tick *Preserve log*, and do on
   the website what the table says (open your followers list, tick a Close Friend, …).
   Compare the request with the constant in `src/constants/constants.ts`: path, query,
   headers, form fields (Payload tab), and the answer (Response tab).
5. Update the constant. If the shape of the answer changed, save the new answer, anonymized, in
   `tests/fixtures` (see its README) and run `npm run test:parsers`: the failing test points
   at the parser to adjust in `src/utils/parsers.ts`.
6. `npm run build`, copy the new bookmarklet (see "Builds" below) and run the connection check
   again on instagram.com.

The console (F12 > Console) also has one line per failure, starting with
`[Instagram changed something]` or `[Instagram is limiting requests]`.

## What depends on Instagram

All of it is in `src/constants/constants.ts`, with the same three notes next to each value.
Parsing of the answers is in `src/utils/parsers.ts` (pure functions, tested in
`tests/parsers.test.ts`).

| Piece (as the check names it) | Constants | Used by | Symptom when it breaks | How to read it again |
|---|---|---|---|---|
| Session | `SESSION_TOKEN_MODULES`, `DTSG_HTML_PATTERNS`, `LSD_HTML_PATTERN`, `CLIENT_REVISION_HTML_PATTERN` | unfollow, everything Bloks | Unfollow fails with "could not find the fb_dtsg/lsd session tokens"; Close Friends / hidden story stop loading | Console: `require("DTSGInitialData").token`, `require("LSD").token`, `require("SiteData").client_revision`. If `require` is gone, search the page source (Ctrl+U) for `DTSGInitialData` and `LSD` |
| All `/api/v1` calls | `INSTAGRAM_WEB_APP_ID`, `INSTAGRAM_ASBD_ID`, `WWW_CLAIM_STORAGE_KEY`, `WWW_CLAIM_RESPONSE_HEADER` | scan, besties, unfollow | The lists answer with the HTML page ("not JSON", "Unexpected token '<'") or HTTP 400 | Any friendships request > Request Headers: `X-IG-App-ID`, `X-ASBD-ID`, `X-IG-WWW-Claim` |
| Followers list / Following list | `friendshipsListPath`, `FOLLOW_LIST_SEARCH_SURFACE` | scan, unfollow check (search of your following list) | Scan stops on the first page: "could not load the followers / following" | Open your followers or following list on your profile; filter `friendships` |
| Close Friends | `BESTIES_PATH` | scan, Close Friends changes (read back) | The Close Friends filter stays disabled | Settings > Close Friends; filter `besties` |
| Unfollow | `unfollowPath`, `UNFOLLOW_CONTAINER_MODULE`, `UNFOLLOW_NAV_CHAIN` | unfollow queue | Every account ends as failed (404 or HTML body) | Unfollow someone from their profile; filter `destroy`; Payload tab |
| Settings screens (Bloks) | `BLOKS_FETCH_PATH`, `BLOKS_FORM_FIELDS`, `BLOKS_VERSION_MODULE`, `BLOKS_VERSION_HTML_PATTERN`, `BLOKS_ERROR_PATTERN` | Close Friends and hidden-story changes and reads | "not a Bloks answer", "missing Bloks version", Bloks error | Settings > Close Friends, tick someone; filter `wbloks`: path, `appid`, `type`, `__bkv`, Payload fields. Console: `require("WebBloksVersioningID").versioningID`. `__user` must stay `"0"` |
| Close Friends / hidden-story change | `BLOKS_CLOSE_FRIEND_ACTION`, `BLOKS_HIDE_STORY_ACTION` | audience menu | Changes fail and nothing changes on Instagram | The `appid` and the Payload `params` of the request sent when you tick/untick someone in Settings > Close Friends and Settings > Hide story from |
| Hidden story | `BLOKS_HIDE_STORY_SCREEN`, `BLOKS_HIDDEN_STORY_MARKER`, `BLOKS_HIDDEN_STORY_LIST_HEADER`, `BLOKS_HIDDEN_STORY_ENTRY_PATTERN` | scan, hidden-story filter | Hidden-story filter disabled; check says "hidden-story list … came back without its list", or 0 accounts when you know there are some | Settings > Hide story from; filter `wbloks`; Response of the `hide_story_from_screen_v2` request; search it for `"user_id"`. The function names around the values (`dkc`, `eud`, `ety`…) change every release; the pattern does not rely on them |
| Limit detection | `LIMIT_HTTP_STATUS`, `LIMIT_TEXT_PATTERN` | every answer | A block reported as "Changed" (or the other way round) | When Instagram blocks something, copy the Response body; add the new wording to the pattern |
| No profile picture | `WITHOUT_PROFILE_PICTURE_URL_IDS` | "Without picture" filter | Accounts without a photo count as having one | `profile_pic_url` of an account with no photo |

### Pending requests (`src/utils/cancel-requests.ts`)

This module comes from upstream (#302 / #381) and is kept **byte for byte identical** to it, so
its fixes can be ported by copying the file. It therefore keeps its own copies of some values
instead of using `constants.ts`:

| Value in `cancel-requests.ts` | Same as | Notes |
|---|---|---|
| `https://www.instagram.com/api/v1/friendships/<id>/following/?…&search_surface=follow_list_page` | `friendshipsListPath`, `FOLLOW_LIST_SEARCH_SURFACE` | Following search, as in `isStillFollowing` |
| `/api/v1/users/<id>/info/`, `/<username>/` (profile page), `/api/v1/friendships/show/<id>/` | not used elsewhere | Profile lookup and relationship check |
| `/api/v1/friendships/destroy/<id>/` and `/create/<id>/`, `container_module: "profile"`, `nav_chain: …` | `unfollowPath`, `UNFOLLOW_CONTAINER_MODULE`, `UNFOLLOW_NAV_CHAIN` | Cancel / unfollow and re-send |
| Its two limit patterns (`feedback_required`, `checkpoint`, `action_blocked`, `rate limit`, `please wait`, `try again later`) | `LIMIT_TEXT_PATTERN` | Its own limit detection |
| `/^for \(;;\);/` | `JSON_GUARD_PREFIX` | |
| Labels of `pending_follow_requests.json` (`USERNAME_LABEL_PATTERN`) | not used elsewhere | Depends on the language of the Instagram data download |

If one of the shared values changes, change it in both places, or wait for upstream to fix
`cancel-requests.ts` and copy the file.

## Porting a fix from upstream

Upstream is <https://github.com/davidarroyo1234/InstagramUnfollowers>; this fork started at
8dc78a6 (#377). Branches in this repository:

- `master`: a clean copy of upstream's master. Never commit to it; it only moves forward from
  `upstream/master`.
- `main`: this fork (default branch).

Remotes: `upstream` is davidarroyo1234/InstagramUnfollowers (fetch only, never push there or
open PRs), `origin` is this private repository.

The layout and names follow upstream on purpose so its commits still apply:

- Upstream logic that this fork did not rewrite stays in the same file and under the same
  names: `utils/utils.ts`, `utils/cancel-requests.ts`, `model/*`, the scan and unfollow loops in
  `main.tsx`, the loops in `components/CancelRequests.tsx`.
- This fork's own code is in separate modules: `utils/audience.ts`, `utils/tags.ts`,
  `utils/backup.ts`, `utils/parsers.ts`, `utils/instagram-errors.ts`,
  `utils/connection-check.ts`, `utils/preview.ts`, `utils/a11y.ts`, and the components.
- The markup and styles are this fork's own (`ws-btn`, `ws-tab`, sheets, light/dark tokens in
  `styles/main.scss`). Upstream's styles are not used.

Steps:

1. Update the clean copy and see what is new:
   ```
   git fetch upstream
   git switch master
   git merge --ff-only upstream/master
   git push origin master
   git log --oneline <last ported sha>..master
   ```
   If `--ff-only` refuses, something was committed to `master` by mistake: do not force it,
   find out what first.
2. `git switch main`, then read each new commit: `git show <sha> --stat`, then each file's
   diff. Port one upstream commit per commit (or a few), in upstream's order, with the upstream
   number in the message ("Port upstream #379: …"). Never merge `master` into `main`: the
   markup and styles differ too much, port by hand.
3. For each change, check whether this fork already solves it another way (search for the
   symptom, not just the code). If it does, skip it and say so in the commit message.
4. Logic: apply it as upstream wrote it. `cancel-requests.ts` and `model/cancel-request.ts`
   can be copied over whole (`git show <sha>:src/utils/cancel-requests.ts > …`), then check with
   `git diff <sha> -- src/utils/cancel-requests.ts` that nothing else differs.
5. New Instagram values from upstream go to `constants.ts` with the three notes, unless they
   live in `cancel-requests.ts`.
6. Markup: redo it with this fork's components (`DropdownMenu`, `SegmentedControl`,
   `ConfirmDialog`, sheets) instead of copying upstream's JSX and CSS. No `alert()` or
   `confirm()`: use `ConfirmDialog`, the toast or an inline message.
7. Strings: new keys go to `en` and `es` in `utils/i18n.ts`. Turkish (`tr`) is partial: keys
   missing there fall back to English; `node scripts/i18n-missing.js tr` lists them. Take an
   upstream Turkish string only if this fork's English means the same as upstream's.
8. Storage keys: upstream uses `iu_*` and `iucr_*`. Before adding one, `grep -rn STORAGE_KEY
   src/constants`. Anything the user makes by hand belongs in the single backup
   (`utils/backup.ts`): add it as an optional field so old backups still import.
9. Check: `npx tsc --noEmit -p .`, `npm run build`, `npm run test:parsers`, and the local
   preview (see below). ESLint reports a large number of quote-style errors that upstream has
   too; only look at the other rules. Then `git push origin main`.

## Builds

- `npm run build`: the production bundle, `dist/dist.js`, and `public/index.html` updated with
  it. The bookmarklet is `javascript:` plus the URL-encoded `(function(){<dist.js>})()`:
  ```
  node -e "const fs=require('fs');fs.writeFileSync('bookmarklet.txt','javascript:'+encodeURIComponent('(function(){'+fs.readFileSync('dist/dist.js','utf8')+'})()'))"
  ```
  `bookmarklet.txt` is in `.gitignore`. This build has no preview mode and no sample data
  (`__PREVIEW__` is false; webpack drops `utils/preview.ts`).
- `npm run build:preview`: development bundle in `dist-preview/`, with the `?preview=` mode.
  Only for the local preview page.
- `npm run test:parsers`: parser tests (node:test, no framework).
- GitHub Pages: `.github/workflows/pages.yaml` runs on every push to `main`: `npm ci`, the
  parser tests, `npm run build`, and publishes only `public/index.html` to
  <https://rmpedrosa.github.io/instagram-unfollowers/>. If the tests fail, nothing is published
  and the old page stays up. Check it in the repository's Actions tab.

## Local preview

`npm run build:preview`, serve the repository folder (`python3 -m http.server`, or
`npx http-server`) and open `http://localhost:8000/public/preview.html`. Nothing calls
Instagram there:

| Parameter | Shows |
|---|---|
| `?preview=scanning` | Finished scan with sample accounts |
| `?preview=loading` | Scan in progress, empty list |
| `?preview=scan-error` | Scan that failed on the followers list |
| `?preview=pending` | Pending requests with sample answers |
| `&n=2000` | Adds that many generated accounts |
| `&check=mixed` | The connection check in Settings shows a limit and a change |

## Screenshots

`assets/resultados.png`, `assets/solicitudes-pendientes.png` and `assets/conexion.png` are shown in the README. They come from the local preview, with sample accounts: never take them from a real account, they would show real usernames and pictures.

Retake them when the screens they show change:

1. `npm run build:preview` and serve the repository folder (see "Local preview").
2. Open each page in Chrome at 1440 x 900 (DevTools > device toolbar > Responsive, 1440 x 900), language Spanish, dark theme:
   - `resultados.png`: `public/preview.html?preview=scanning`
   - `solicitudes-pendientes.png`: `public/preview.html?preview=pending`
   - `conexion.png`: `public/preview.html?preview=scanning&check=mixed`, open Settings, press "Comprobar" under "Conexión con Instagram" and scroll to that section.
3. DevTools > Ctrl + Shift + P > "Capture screenshot", and save over the file in `assets/`.
