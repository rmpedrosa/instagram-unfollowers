# Saved Instagram answers

Real answers captured on 2 December 2026 from instagram.com (logged in, Chrome), anonymized
before they were saved. They are what `tests/parsers.test.ts` checks the parsers against.

| File | Request | What was kept / changed |
|---|---|---|
| `followers-page.json` | `GET /api/v1/friendships/<id>/followers/?count=3&search_surface=follow_list_page` | Field names, nesting and types as received. Users cut to 2 and each group's facepile to 1. Every id, username, full name, picture URL and cursor replaced with `sample` values. |
| `following-page.json` | `GET /api/v1/friendships/<id>/following/?count=3&search_surface=follow_list_page&order=date_followed_latest` | Same. Instagram returned the whole list in one page (`has_more: false`, no `next_max_id`). |
| `besties-page.json` | `GET /api/v1/friendships/besties/` | Same. Note `pk` and `fbid_v2` arrive as numbers here, as strings in the other two. `page_size` is the real value (132) although users are cut to 2. |
| `hidden-story-screen.txt` | `POST /async/wbloks/fetch/?appid=…hide_story_from_screen_v2&type=app` | Start of the answer, the first three entries of the list and the piece of the screen that names the `hide_story_from` action. The rest (about 370 KB) is cut, so the text is not valid JSON on purpose. Ids, usernames, names and URLs replaced; the minified function names (`dkc`, `f4i`, `eud`, `ety`…) are real. |
| `page-modules.html` | The `require` data in instagram.com's page HTML | The module entries around the session tokens and the Bloks version. Token values replaced. |
| `not-found.html` | `GET` of a route that does not exist under `/api/v1/friendships/` | Start of the 404 page, as Instagram sends it. |
| `bloks-error.html` | Bloks request with an appid that does not exist | Start of the HTTP 500 page. |

To refresh them, repeat the request in DevTools (Network tab, right click, Copy response),
replace every id, username, name, URL and token, and keep everything else as it is.
