import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSession } from "./jellyfin.js";

test("describes what is playing", () => {
  const session = parseSession({
    Id: "1",
    UserName: "sam",
    NowPlayingItem: {
      Name: "Pilot",
      SeriesName: "Show",
      ParentIndexNumber: 1,
      IndexNumber: 2,
      RunTimeTicks: 200,
    },
    PlayState: { PlayMethod: "Transcode", PositionTicks: 50 },
  });
  assert.equal(session?.title, "Show");
  assert.equal(session?.subtitle, "S01E02 · Pilot");
  assert.equal(session?.progressPercent, 25);
  assert.equal(session?.isPaused, false);
});

test("ignores idle sessions and tolerates missing details", () => {
  assert.equal(parseSession({ Id: "1" }), null);
  assert.equal(parseSession({ NowPlayingItem: { Name: "Film" } })?.progressPercent, 0);
});
