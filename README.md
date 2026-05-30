# animus-subject-musicbrainz-recordings

Animus subject backend for MusicBrainz recording search results.

The plugin queries the MusicBrainz recording search API, maps recording records into Animus subjects, and supports local filtering by status, assignee, labels, and update time.

## Configuration

All settings are optional.

| Environment variable | Description |
| --- | --- |
| `MUSICBRAINZ_RECORDING_QUERY` | MusicBrainz Lucene recording query. Defaults to `recording:"We Will Rock You" AND arid:0383dadf-2a4e-4d10-a46a-e9e041da8eb3`. |
| `MUSICBRAINZ_RECORDING_ARTIST_MBID` | Artist MBID filter appended to the query. |
| `MUSICBRAINZ_RECORDING_ISRC` | ISRC filter appended to the query. |
| `MUSICBRAINZ_USER_AGENT` | Meaningful MusicBrainz User-Agent with app and contact information. |
| `MUSICBRAINZ_API_URL` | API base URL. Defaults to `https://musicbrainz.org/ws/2`. |
| `MUSICBRAINZ_RECORDING_LOCAL_QUERY` | Local text query applied after fetch. |
| `MUSICBRAINZ_RECORDING_LIMIT` | Maximum recordings to return, 1-100. Defaults to `25`. |

## Development

```bash
npm ci
npm run typecheck
npm test
npm run build
npm run manifest
```

## Install

```bash
animus plugin install launchapp-dev/animus-subject-musicbrainz-recordings
```
