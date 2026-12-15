import type { Playback, ProgressMutation, ProgressRecord, WatchPosition } from "@/models/Events/progress";

const PREFIX = "sessions:resume:";
const SESSION = "sessions:resume-session";

interface Snapshot extends WatchPosition {
  restart: boolean;
}

interface SavedProgress {
  latest: Snapshot;
  pending?: ProgressMutation;
  localOnly?: boolean;
}

export type SaveProgress = (eventId: number, body: ProgressMutation) => Promise<ProgressRecord>;

export function clearWatchProgress() {
  try {
    localStorage.setItem(SESSION, crypto.randomUUID());
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(PREFIX)) localStorage.removeItem(key);
    }
  } catch {
    // Storage can be disabled in private browsing.
  }
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function restore(key: string): SavedProgress | undefined {
  try {
    const saved = JSON.parse(read(key) ?? "null");
    if (Number.isFinite(saved?.latest?.position_s)) return saved;
  } catch {
    return undefined;
  }
}

export function watchProgress(playback: Playback, save: SaveProgress | undefined, onConflict: (position: number) => void) {
  const { event_id: eventId, video_id: assetId, media_version: version, duration_s: duration } = playback;
  const key = `${PREFIX}${eventId}:${assetId}:${version}`;
  const session = read(SESSION);
  const saved = restore(key);
  const playSessionId = crypto.randomUUID();
  const finished = (seconds: number) => seconds >= duration * 0.95 || duration - seconds <= 30;
  const position = save ? (playback.resume_position_s ?? 0) : 0;
  let revision = playback.revision ?? 0;
  const stored = saved?.pending;
  let pending = save && stored?.asset_id === assetId && stored.media_version === version ? stored : undefined;
  let latest: Snapshot =
    (pending || !save || saved?.localOnly) && saved
      ? saved.latest
      : {
          position_s: position,
          completed: position > 0 && finished(position),
          restart: false,
        };
  let sequence = 0;
  let sending = false;
  let restarting = latest.completed;
  let localOnly = !save;
  const active = () => session === read(SESSION);

  function persist() {
    if (!active()) return;
    try {
      localStorage.setItem(key, JSON.stringify({ latest, pending, localOnly }));
    } catch {
      // Continue in memory when the storage quota is exhausted.
    }
  }

  function mutation(): ProgressMutation {
    return {
      ...latest,
      asset_id: assetId,
      media_version: version,
      duration_s: duration,
      play_session_id: playSessionId,
      sequence: ++sequence,
      mutation_id: crypto.randomUUID(),
      base_revision: revision,
      origin_platform: "web",
    };
  }

  function matches(record: ProgressRecord) {
    return record?.asset_id === assetId && record.media_version === version && Number.isInteger(record.revision);
  }

  async function flush() {
    if (localOnly || !save || !pending || sending || !active()) return;
    sending = true;
    const operation = pending;
    try {
      const record = await save(eventId, operation);
      if (!active() || !matches(record) || record.mutation_id !== operation.mutation_id) return;
      ({ revision } = record);
      if (operation.restart) latest = { ...latest, restart: false };
      pending =
        latest.position_s !== operation.position_s || latest.completed !== operation.completed || latest.restart
          ? mutation()
          : undefined;
      persist();
    } catch (error) {
      const { status, data } = error as { status?: number; data?: { code?: string; canonical?: ProgressRecord } };
      const canonical = data?.canonical;
      if (!active()) return;
      if (status === 409 && data?.code === "revision_conflict" && canonical && matches(canonical)) {
        ({ revision } = canonical);
        latest = { position_s: canonical.position_s, completed: canonical.completed, restart: false };
        restarting = canonical.completed;
        pending = undefined;
        persist();
        onConflict(canonical.completed ? 0 : canonical.position_s);
      } else if (status && status >= 400 && status < 500 && status !== 429) {
        pending = undefined;
        localOnly = true;
        persist();
      }
      // A lost reply leaves the immutable operation in place for the next checkpoint.
      return;
    } finally {
      sending = false;
    }
    if (pending) void flush();
  }

  return {
    resume: latest.completed ? 0 : latest.position_s,
    flush,
    checkpoint(seconds: number, ended = false) {
      if (!active() || !Number.isFinite(seconds) || duration <= 0) return;
      const position_s = Math.max(0, Math.min(duration, Math.floor(seconds)));
      if (latest.completed && position_s < 30) restarting = true;
      if (latest.completed && (!restarting || position_s < 30) && !ended) return;
      const restart = restarting && position_s >= 30 && !ended;
      latest = { position_s, completed: ended || finished(position_s), restart: latest.restart || restart };
      restarting = false;
      if (!localOnly && !pending) pending = mutation();
      persist();
      void flush();
    },
  };
}
