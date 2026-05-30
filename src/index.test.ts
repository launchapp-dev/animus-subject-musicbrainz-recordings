import { describe, expect, it } from "vitest";
import {
  artistCreditString,
  durationSeconds,
  labelsFromRecord,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  parseRecordingSubjectId,
  priorityFromRecord,
  queryWithConfiguredFilters,
  recordingId,
  recordingSubjectId,
  statusFromRecord,
  subjectFromRecord,
  titleFromRecord,
  toIsoDate,
} from "./index";

const config = {
  apiUrl: "https://musicbrainz.org/ws/2",
  query: 'recording:"We Will Rock You"',
  userAgent: "animus-test/0.1 (mailto:opensource@launchapp.dev)",
  limit: 25,
};

const recording = {
  id: "f7a9b5a2-dfdf-4093-8ab1-dac10add6a37",
  title: "We Will Rock You",
  length: 187013,
  score: 100,
  "first-release-date": "1977-10-07",
  "artist-credit": [
    {
      name: "Queen",
      joinphrase: "",
      artist: {
        id: "0383dadf-2a4e-4d10-a46a-e9e041da8eb3",
        name: "Queen",
        "sort-name": "Queen",
        type: "Group",
        country: "GB",
      },
    },
  ],
  isrcs: ["GBUM71029604"],
  releases: [{ id: "b1f7c8f0-34f8-3c81-ae4c-2345f43a7a90", title: "News of the World", date: "1977", country: "GB", status: "Official" }],
};

describe("MusicBrainz recording helpers", () => {
  it("builds ids", () => {
    expect(recordingSubjectId(recording.id)).toBe("musicbrainz.recording:f7a9b5a2-dfdf-4093-8ab1-dac10add6a37");
    expect(parseRecordingSubjectId("musicbrainz.recording:f7a9b5a2-dfdf-4093-8ab1-dac10add6a37")).toBe(recording.id);
    expect(() => parseRecordingSubjectId("musicbrainz.recording:not-a-mbid")).toThrow(/expected id/);
  });

  it("maps records to subjects", () => {
    const subject = subjectFromRecord(config, recording, "2026-05-30T06:00:00Z");
    expect(subject.id).toBe("musicbrainz.recording:f7a9b5a2-dfdf-4093-8ab1-dac10add6a37");
    expect(subject.kind).toBe("musicbrainz.recording");
    expect(subject.title).toBe("We Will Rock You - Queen");
    expect(subject.status).toBe("ready");
    expect(subject.native_status).toBe("released");
    expect(subject.assignee).toBe("Queen");
    expect(subject.priority).toBe(3);
    expect(subject.url).toBe("https://musicbrainz.org/recording/f7a9b5a2-dfdf-4093-8ab1-dac10add6a37");
    expect(subject.custom?.duration_seconds).toBe(187);
  });

  it("extracts recording fields", () => {
    expect(recordingId(recording)).toBe(recording.id);
    expect(titleFromRecord(recording)).toBe("We Will Rock You - Queen");
    expect(artistCreditString(recording)).toBe("Queen");
    expect(durationSeconds(recording)).toBe(187);
    expect(nativeStatus({ ...recording, video: true })).toBe("video");
    expect(statusFromRecord({ ...recording, score: 57 })).toBe("in-progress");
    expect(priorityFromRecord({ ...recording, score: 57 })).toBe(2);
  });

  it("labels and filters records", () => {
    expect(labelsFromRecord(recording)).toEqual(["musicbrainz", "recording", "released", "artist:Queen", "released:1977", "isrc:GBUM71029604", "score:100"]);
    expect(matchesConfiguredFilters({ ...config, localQuery: "news" }, recording)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "does-not-match" }, recording)).toBe(false);
    expect(matchesFilters(config, recording, { labels_all: ["musicbrainz", "recording"] })).toBe(true);
  });

  it("normalizes query and dates", () => {
    expect(queryWithConfiguredFilters({ ...config, artistMbid: "0383dadf-2a4e-4d10-a46a-e9e041da8eb3", isrc: "GBUM71029604" })).toBe(
      'recording:"We Will Rock You" AND arid:0383dadf-2a4e-4d10-a46a-e9e041da8eb3 AND isrc:GBUM71029604',
    );
    expect(toIsoDate("1977")).toBe("1977-01-01T00:00:00.000Z");
    expect(toIsoDate("1977-10")).toBe("1977-10-01T00:00:00.000Z");
  });
});
