// Parser tests against saved, anonymized Instagram answers (tests/fixtures, see its README).
// When Instagram changes an answer, save the new one here first: the failing test shows which
// constant in src/constants/constants.ts has to change.
import { test } from "node:test";
import * as assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  isLimitAnswer,
  checkAudienceListComplete,
  parseBloksAnswer,
  parseBloksVersion,
  parseFriendshipsPage,
  parseHiddenStoryScreen,
  parseSessionTokens,
  parseUnfollowAnswer,
  RawAnswer,
  stripJsonPrefix,
} from "../src/utils/parsers";
import { BloksError, InstagramApiError, InstagramError } from "../src/utils/instagram-errors";

// Compiled to .test-build/tests, so fixtures are two levels up from here.
const fixture = (name: string): string => readFileSync(join(__dirname, "..", "..", "tests", "fixtures", name), "utf8");

const json = (text: string, extra: Partial<RawAnswer> = {}): RawAnswer => ({
  status: 200,
  ok: true,
  contentType: "application/json; charset=utf-8",
  text,
  ...extra,
});

const FOLLOWERS_URL = "https://www.instagram.com/api/v1/friendships/1/followers/?count=3";
const FOLLOWING_URL = "https://www.instagram.com/api/v1/friendships/1/following/?count=3";
const BESTIES_URL = "https://www.instagram.com/api/v1/friendships/besties/";

test("followers page: users and cursor", () => {
  const page = parseFriendshipsPage(json(fixture("followers-page.json"), { url: FOLLOWERS_URL }));
  assert.equal(page.users?.length, 2);
  assert.equal(page.users?.[0].username, "sample.user1");
  assert.equal(page.users?.[0].pk_id, "70000002222");
  assert.equal(page.has_more, true);
  assert.equal(page.next_max_id, "sample_next_max_id");
});

test("following page: last page has no cursor", () => {
  const page = parseFriendshipsPage(json(fixture("following-page.json"), { url: FOLLOWING_URL }));
  assert.equal(page.users?.length, 2);
  assert.equal(page.has_more, false);
  assert.equal(page.next_max_id, undefined);
});

test("besties page: numeric pk is accepted", () => {
  const page = parseFriendshipsPage(json(fixture("besties-page.json"), { url: BESTIES_URL }));
  assert.equal(page.users?.length, 2);
  assert.equal(typeof page.users?.[0].pk, "number");
  assert.equal(page.next_max_id, null);
});

test("HTML instead of JSON is a change, flagged notJson and named by list", () => {
  assert.throws(
    () => parseFriendshipsPage(json(fixture("not-found.html"), { url: FOLLOWERS_URL, contentType: "text/html; charset=utf-8" })),
    (error: unknown) =>
      error instanceof InstagramApiError && error.notJson && error.failure === "changed" && error.piece === "followers" && error.snippet.startsWith("<!DOCTYPE html>"),
  );
});

test("404 page is a change, not a limit", () => {
  assert.throws(
    () => parseFriendshipsPage(json(fixture("not-found.html"), { status: 404, ok: false, url: BESTIES_URL, contentType: "text/html; charset=utf-8" })),
    (error: unknown) => error instanceof InstagramApiError && error.failure === "changed" && error.piece === "besties" && error.status === 404,
  );
});

test("429 and 'please wait' are limits", () => {
  assert.throws(
    () => parseFriendshipsPage(json('{"message":"Please wait a few minutes before you try again.","status":"fail"}', { status: 429, ok: false, url: FOLLOWING_URL })),
    (error: unknown) => error instanceof InstagramApiError && error.failure === "limited" && error.piece === "following",
  );
  assert.throws(
    () => parseFriendshipsPage(json('{"message":"Please wait a few minutes before you try again.","status":"fail"}', { url: FOLLOWING_URL })),
    (error: unknown) => error instanceof InstagramApiError && error.failure === "limited",
  );
  assert.equal(isLimitAnswer(200, '{"message":"feedback_required"}'), true);
  assert.equal(isLimitAnswer(200, '{"status":"ok"}'), false);
});

test("a JSON answer without a users list is a change", () => {
  assert.throws(
    () => parseFriendshipsPage(json('{"status":"ok"}', { url: FOLLOWERS_URL })),
    (error: unknown) => error instanceof InstagramApiError && error.failure === "changed" && /users/.test(error.message),
  );
});

test("session tokens and Bloks version from the page modules", () => {
  const html = fixture("page-modules.html");
  assert.deepEqual(parseSessionTokens(html), { fbDtsg: "SAMPLE_FB_DTSG_TOKEN:12:1111111111", lsd: "SAMPLE_LSD_TOKEN", revision: "1012345678" });
  assert.equal(parseBloksVersion(html), "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef");
  assert.equal(parseSessionTokens("<html></html>"), null);
  assert.equal(parseBloksVersion("<html></html>"), null);
});

test("hidden-story screen: every account in the list, both minified names", () => {
  const text = parseBloksAnswer(json(fixture("hidden-story-screen.txt"), { contentType: "text/javascript; charset=utf-8" }), "hiddenStory");
  assert.ok(text.startsWith("{"), "the for (;;); guard is removed");
  const index = parseHiddenStoryScreen(text);
  assert.deepEqual([...index.ids].sort(), ["70000001111", "70000002222", "70000003333"]);
  assert.deepEqual([...index.usernames].sort(), ["sample.hidden1", "sample.hidden2", "sample.hidden3"]);
});

test("hidden-story screen without its marker is a change", () => {
  assert.throws(
    () => parseHiddenStoryScreen('{"__ar":1,"payload":{"layout":{}}}'),
    (error: unknown) => error instanceof BloksError && !error.blocked && error.piece === "hiddenStory",
  );
});

test("Bloks: HTML error page, error object and limit", () => {
  assert.throws(
    () => parseBloksAnswer(json(fixture("bloks-error.html"), { status: 500, ok: false, contentType: "text/html" }), "audienceChange"),
    (error: unknown) => error instanceof BloksError && !error.blocked && error.status === 500,
  );
  assert.throws(
    () => parseBloksAnswer(json('for (;;);{"__ar":1,"error":1357004,"errorSummary":"Sorry, something went wrong"}'), "audienceChange"),
    (error: unknown) => error instanceof BloksError && !error.blocked,
  );
  assert.throws(
    () => parseBloksAnswer(json('for (;;);{"__ar":1,"error":1390008,"errorSummary":"Rate limit exceeded"}'), "audienceChange"),
    (error: unknown) => error instanceof BloksError && error.blocked && error.failure === "limited",
  );
});

test("unfollow answers", () => {
  const ok = parseUnfollowAnswer(json('{"friendship_status":{"following":false,"outgoing_request":false},"status":"ok"}'));
  assert.equal(ok.outcome, "answered");
  assert.equal(parseUnfollowAnswer(json('{"message":"feedback_required","spam":true,"status":"fail"}', { status: 400, ok: false })).outcome, "blocked");
  assert.equal(parseUnfollowAnswer(json("", { status: 429, ok: false })).outcome, "blocked");
  const html = parseUnfollowAnswer(json(fixture("not-found.html"), { status: 404, ok: false, contentType: "text/html" }));
  assert.equal(html.outcome, "failed");
  assert.match(html.outcome === "failed" ? html.detail : "", /not JSON/);
});

test("JSON guard prefix", () => {
  assert.equal(stripJsonPrefix('for (;;);{"a":1}'), '{"a":1}');
  assert.equal(stripJsonPrefix('{"a":1}'), '{"a":1}');
});

test("hidden-story list that reads empty or partly is unknown, not 'nobody'", () => {
  const isIncomplete = (error: unknown) => error instanceof InstagramError && error.failure === "incomplete" && error.piece === "hiddenStory";
  const text = parseBloksAnswer(json(fixture("hidden-story-screen.txt")), "hiddenStory");
  // The list is there but no entry matches (values renamed by Instagram, say).
  assert.throws(() => parseHiddenStoryScreen(text.replace(/\(eud, \d+\)|\(ety, \d+\)/g, "(eud, x)")), isIncomplete);
  // One of the three entries no longer matches: two read out of three is not trusted either.
  assert.throws(() => parseHiddenStoryScreen(text.replace("(eud, 70000002222)", "(eud, \\\"x\\\")")), isIncomplete);
});

test("Close Friends list that is empty or short is unknown", () => {
  const isIncomplete = (error: unknown) => error instanceof InstagramError && error.failure === "incomplete" && error.piece === "besties";
  assert.throws(() => checkAudienceListComplete("besties", 0, 0), isIncomplete);
  assert.throws(() => checkAudienceListComplete("besties", 2, 130), isIncomplete);
  assert.doesNotThrow(() => checkAudienceListComplete("besties", 2, 0));
  // The saved page is complete: page_size matches the users it carries once trimmed to them.
  const page = parseFriendshipsPage(json(fixture("besties-page.json"), { url: BESTIES_URL }));
  assert.equal(page.users?.length, 2);
});
