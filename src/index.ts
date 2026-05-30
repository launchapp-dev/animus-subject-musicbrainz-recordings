import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-musicbrainz-recordings";
const VERSION = "0.1.0";
const SUBJECT_KIND = "musicbrainz.recording";
const DEFAULT_API_URL = "https://musicbrainz.org/ws/2";
const DEFAULT_QUERY = 'recording:"We Will Rock You" AND arid:0383dadf-2a4e-4d10-a46a-e9e041da8eb3';
const DEFAULT_USER_AGENT = `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME}; mailto:opensource@launchapp.dev)`;

interface Config {
  apiUrl: string;
  query: string;
  artistMbid?: string;
  isrc?: string;
  userAgent: string;
  localQuery?: string;
  limit: number;
}

interface MusicBrainzArtist {
  id?: string;
  name?: string;
  "sort-name"?: string;
  type?: string;
  country?: string;
  disambiguation?: string;
}

interface MusicBrainzArtistCredit {
  name?: string;
  joinphrase?: string;
  artist?: MusicBrainzArtist;
}

interface MusicBrainzReleaseGroup {
  id?: string;
  title?: string;
  "primary-type"?: string;
  "secondary-types"?: string[];
}

interface MusicBrainzRelease {
  id?: string;
  title?: string;
  date?: string;
  country?: string;
  status?: string;
  disambiguation?: string;
  "release-group"?: MusicBrainzReleaseGroup;
}

interface MusicBrainzTag {
  count?: number;
  name?: string;
}

interface MusicBrainzRecording {
  id?: string;
  title?: string;
  length?: number;
  score?: number;
  disambiguation?: string;
  video?: boolean;
  "first-release-date"?: string;
  "artist-credit"?: MusicBrainzArtistCredit[];
  releases?: MusicBrainzRelease[];
  isrcs?: string[];
  tags?: MusicBrainzTag[];
  genres?: MusicBrainzTag[];
}

interface MusicBrainzRecordingSearchResponse {
  created?: string;
  count?: number;
  offset?: number;
  recordings?: MusicBrainzRecording[];
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readConfig(): Config {
  return {
    apiUrl: normalizeBaseUrl(optionalEnv("MUSICBRAINZ_API_URL"), DEFAULT_API_URL),
    query: optionalEnv("MUSICBRAINZ_RECORDING_QUERY") ?? DEFAULT_QUERY,
    artistMbid: optionalEnv("MUSICBRAINZ_RECORDING_ARTIST_MBID"),
    isrc: optionalEnv("MUSICBRAINZ_RECORDING_ISRC"),
    userAgent: optionalEnv("MUSICBRAINZ_USER_AGENT") ?? DEFAULT_USER_AGENT,
    localQuery: optionalEnv("MUSICBRAINZ_RECORDING_LOCAL_QUERY"),
    limit: readPositiveInt(optionalEnv("MUSICBRAINZ_RECORDING_LIMIT"), 25, 100),
  };
}

function encodePart(value: string): string {
  return encodeURIComponent(value);
}

function decodePart(value: string): string {
  return decodeURIComponent(value);
}

function recordingSubjectId(id: string): string {
  return `${SUBJECT_KIND}:${encodePart(id)}`;
}

function parseRecordingSubjectId(id: string): string {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const mbid = decodePart(raw).trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(mbid)) {
    throw new Error(`expected id '${SUBJECT_KIND}:<recording-mbid>', got '${id}'`);
  }
  return mbid;
}

function recordingId(record: MusicBrainzRecording): string {
  return record.id ?? "";
}

function toIsoDate(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const normalized = /^\d{4}$/.test(value) ? `${value}-01-01` : /^\d{4}-\d{2}$/.test(value) ? `${value}-01` : value;
  const millis = Date.parse(normalized);
  return Number.isFinite(millis) ? new Date(millis).toISOString() : undefined;
}

function durationSeconds(record: MusicBrainzRecording): number | undefined {
  if (!record.length || record.length < 1) return undefined;
  return Math.round(record.length / 1000);
}

function artistCreditString(record: MusicBrainzRecording): string | undefined {
  const credit = record["artist-credit"] ?? [];
  const rendered = credit
    .map((part) => `${part.name ?? part.artist?.name ?? ""}${part.joinphrase ?? ""}`)
    .join("")
    .trim();
  return rendered || undefined;
}

function firstArtistName(record: MusicBrainzRecording): string | undefined {
  const first = record["artist-credit"]?.[0];
  return first?.name ?? first?.artist?.name;
}

function nativeStatus(record: MusicBrainzRecording): string {
  if (record.video) return "video";
  if (record["first-release-date"]) return "released";
  return "recording";
}

function statusFromRecord(record: MusicBrainzRecording): SubjectStatus {
  if ((record.score ?? 100) < 70) return "in-progress";
  return "ready";
}

function priorityFromRecord(record: MusicBrainzRecording): number {
  if ((record.score ?? 100) < 70) return 2;
  return 3;
}

function titleFromRecord(record: MusicBrainzRecording): string {
  const artistCredit = artistCreditString(record);
  const title = record.title ?? recordingId(record);
  return artistCredit ? `${title} - ${artistCredit}` : title;
}

function labelsFromRecord(record: MusicBrainzRecording): string[] {
  const labels = new Set<string>(["musicbrainz", "recording", nativeStatus(record)]);
  const artistName = firstArtistName(record);
  if (artistName) labels.add(`artist:${artistName}`);
  if (record["first-release-date"]) labels.add(`released:${record["first-release-date"].slice(0, 4)}`);
  if (record.isrcs?.[0]) labels.add(`isrc:${record.isrcs[0]}`);
  if (record.video) labels.add("video");
  if (record.score !== undefined) labels.add(`score:${Math.floor(record.score / 10) * 10}`);
  return [...labels];
}

function subjectFromRecord(_config: Config, record: MusicBrainzRecording, fetchedAt = new Date().toISOString()): Subject {
  const releasedAt = toIsoDate(record["first-release-date"]);
  const seconds = durationSeconds(record);
  return {
    id: recordingSubjectId(recordingId(record)),
    kind: SUBJECT_KIND,
    title: titleFromRecord(record),
    description: [record.disambiguation, record["first-release-date"], seconds ? `${seconds}s` : undefined].filter(Boolean).join(" ") || `MusicBrainz recording ${recordingId(record)}`,
    status: statusFromRecord(record),
    created_at: releasedAt ?? fetchedAt,
    updated_at: fetchedAt,
    labels: labelsFromRecord(record),
    assignee: firstArtistName(record),
    url: recordingId(record) ? `https://musicbrainz.org/recording/${recordingId(record)}` : undefined,
    native_status: nativeStatus(record),
    priority: priorityFromRecord(record),
    custom: {
      mbid: recordingId(record),
      title: record.title,
      artist_credit: artistCreditString(record),
      first_release_date: record["first-release-date"],
      length_ms: record.length,
      duration_seconds: seconds,
      score: record.score,
      disambiguation: record.disambiguation,
      video: record.video,
      isrcs: record.isrcs,
      releases: record.releases,
      tags: record.tags,
      genres: record.genres,
      raw: record,
    },
  };
}

function queryWithConfiguredFilters(config: Config): string {
  const parts = [config.query];
  if (config.artistMbid) parts.push(`arid:${config.artistMbid}`);
  if (config.isrc) parts.push(`isrc:${config.isrc}`);
  return parts.join(" AND ");
}

function matchesConfiguredFilters(config: Config, record: MusicBrainzRecording): boolean {
  if (!config.localQuery) return true;
  const needle = config.localQuery.toLowerCase();
  const haystack = [
    record.id,
    record.title,
    record.disambiguation,
    record["first-release-date"],
    artistCreditString(record),
    record["artist-credit"]?.map((credit) => credit.artist?.id).join(" "),
    record.releases?.map((release) => [release.id, release.title, release.date, release.country, release.status].filter(Boolean).join(" ")).join(" "),
    record.isrcs?.join(" "),
    record.tags?.map((tag) => tag.name).join(" "),
    record.genres?.map((genre) => genre.name).join(" "),
  ].join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, record: MusicBrainzRecording, params: SubjectListParams): boolean {
  if (!recordingId(record) || !matchesConfiguredFilters(config, record)) return false;
  const subject = subjectFromRecord(config, record);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((label) => labels.has(label))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((label) => labels.has(label))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

class MusicBrainzRecordingsClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(path: string, query: Record<string, string | number | undefined> = {}): Promise<T> {
    const url = new URL(`${this.config.apiUrl}${path}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": this.config.userAgent,
      },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`MusicBrainz API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return JSON.parse(text) as T;
  }

  async list(): Promise<MusicBrainzRecording[]> {
    const response = await this.requestJson<MusicBrainzRecordingSearchResponse>("/recording/", {
      query: queryWithConfiguredFilters(this.config),
      fmt: "json",
      limit: this.config.limit,
    });
    return response.recordings ?? [];
  }

  async get(id: string): Promise<MusicBrainzRecording> {
    return this.requestJson<MusicBrainzRecording>(`/recording/${encodePart(id)}`, {
      fmt: "json",
      inc: "artists+releases+tags+genres+isrcs",
    });
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: MusicBrainzRecordingsClient; config: Config } | null = null;
  const runtime = (): { client: MusicBrainzRecordingsClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new MusicBrainzRecordingsClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const records = await client.list();
      return {
        subjects: records.filter((record) => matchesFilters(config, record, params)).map((record) => subjectFromRecord(config, record)),
        next_cursor: null,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client, config } = runtime();
      return subjectFromRecord(config, await client.get(parseRecordingSubjectId(params.id)));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["recording", "released", "video"],
        status_dispatch_hints: [
          { native_status: "released", status: "ready" },
          { native_status: "video", status: "ready" },
        ],
        custom_fields: ["mbid", "title", "artist_credit", "first_release_date", "length_ms", "duration_seconds", "score", "disambiguation", "video", "isrcs", "releases", "tags", "genres", "raw"],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.list();
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  MusicBrainzRecordingsClient,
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
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "MusicBrainz recording search subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "MUSICBRAINZ_RECORDING_QUERY", description: `Optional MusicBrainz Lucene recording query. Defaults to ${DEFAULT_QUERY}.`, required: false },
    { name: "MUSICBRAINZ_RECORDING_ARTIST_MBID", description: "Optional MusicBrainz artist MBID filter appended to the recording query.", required: false },
    { name: "MUSICBRAINZ_RECORDING_ISRC", description: "Optional ISRC filter appended to the recording query.", required: false },
    { name: "MUSICBRAINZ_USER_AGENT", description: "Optional meaningful MusicBrainz User-Agent with app and contact information.", required: false },
    { name: "MUSICBRAINZ_API_URL", description: `Optional MusicBrainz API base URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "MUSICBRAINZ_RECORDING_LOCAL_QUERY", description: "Optional local text query applied to recordings after fetch.", required: false },
    { name: "MUSICBRAINZ_RECORDING_LIMIT", description: "Optional maximum recording count from 1 to 100. Defaults to 25.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
