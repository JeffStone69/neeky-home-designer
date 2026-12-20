import assert from "node:assert/strict";
import test from "node:test";
import {
  INTRO_PREF_KEY,
  SPLASH_ACTIONS,
  SPLASH_POSTER,
  SPLASH_VIDEO,
  SPLASH_VIDEO_WEBM,
  parseSplashQuery,
  readIntroPref,
  shouldShowSplash,
  splashAssetUrls,
  splashHtml,
  writeIntroPref,
} from "../js/splash.js";

function memoryStorage(init = {}) {
  const data = { ...init };
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
  };
}

test("splash query flags force or skip the intro", () => {
  assert.equal(parseSplashQuery(""), "default");
  assert.equal(parseSplashQuery("?splash=1"), "force");
  assert.equal(parseSplashQuery("splash=true"), "force");
  assert.equal(parseSplashQuery("?splash=0"), "skip");
  assert.equal(parseSplashQuery("?splash=false"), "skip");
  assert.equal(parseSplashQuery("?splash=pref"), "pref");
});

test("the intro preference stays off the plan storage key", () => {
  const storage = memoryStorage();
  assert.deepEqual(readIntroPref(storage), { skip: false });
  writeIntroPref(storage, { skip: true });
  assert.equal(storage.getItem(INTRO_PREF_KEY), JSON.stringify({ skip: true }));
  assert.equal(storage.getItem("neeky-home-designer-v2"), null);
  assert.deepEqual(readIntroPref(storage), { skip: true });
  writeIntroPref(storage, { skip: false });
  assert.deepEqual(readIntroPref(storage), { skip: false });
});

test("startup shows the splash unless skipped by query, preference, or webdriver", () => {
  const storage = memoryStorage();
  assert.equal(shouldShowSplash({ storage }), true);
  assert.equal(shouldShowSplash({ search: "?splash=0", storage }), false);
  assert.equal(shouldShowSplash({ webdriver: true, storage }), false);
  assert.equal(shouldShowSplash({ search: "?splash=1", webdriver: true, storage }), true);
  assert.equal(shouldShowSplash({ search: "?splash=pref", webdriver: true, storage }), true);
  writeIntroPref(storage, { skip: true });
  assert.equal(shouldShowSplash({ storage }), false);
  assert.equal(shouldShowSplash({ search: "?splash=pref", webdriver: true, storage }), false);
  assert.equal(shouldShowSplash({ search: "?splash=1", storage }), true);
});

test("the splash markup lists the five startup actions and skip controls", () => {
  const html = splashHtml();
  assert.match(html, /id="neeky-splash"/);
  assert.match(html, /role="dialog"/);
  assert.match(html, /aria-modal="true"/);
  assert.match(html, /id="splash-video"/);
  assert.match(html, /muted/);
  assert.match(html, /playsinline/);
  assert.match(html, /Click anywhere to skip/);
  assert.match(html, /Don't show intro on startup/);
  assert.match(html, /Replay intro/);
  assert.match(html, new RegExp(SPLASH_VIDEO.replaceAll(".", "\\.")));
  assert.match(html, new RegExp(SPLASH_VIDEO_WEBM.replaceAll(".", "\\.")));
  assert.match(html, new RegExp(SPLASH_POSTER.replaceAll(".", "\\.")));
  for (const action of SPLASH_ACTIONS) {
    assert.match(html, new RegExp(`data-splash="${action.id}"`));
    assert.match(html, new RegExp(action.label));
  }
});

test("single-file builds can supply an embedded poster", () => {
  const urls = splashAssetUrls({ posterDataUri: "data:image/jpeg;base64,abc" });
  assert.equal(urls.video, SPLASH_VIDEO);
  assert.equal(urls.videoWebm, SPLASH_VIDEO_WEBM);
  assert.equal(urls.poster, "data:image/jpeg;base64,abc");
  assert.equal(splashAssetUrls(urls).poster, "data:image/jpeg;base64,abc");
  assert.match(splashHtml(urls), /poster="data:image\/jpeg;base64,abc"/);
});
