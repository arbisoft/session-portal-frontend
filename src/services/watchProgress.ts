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

type CanonicalProgress = Omit<ProgressRecord, "mutation_id"> & { event_id: number; duration_s: number };

interface ProgressError {
  status?: number | string;
  originalStatus?: number;
  data?: {
    code?: string;
    canonical?: CanonicalProgress;
  };
}

function responseStatus({ status, originalStatus }: ProgressError) {
  return status === "PARSING_ERROR" ? originalStatus : status;
}

function canRetry(error: ProgressError) {
  const { status, data } = error;
  const httpStatus = responseStatus(error);
  return (
    status === "FETCH_ERROR" ||
    status === "TIMEOUT_ERROR" ||
    (httpStatus === 401 && data?.code === "token_not_valid") ||
    httpStatus === 429 ||
    (typeof httpStatus === "number" && httpStatus >= 500 && httpStatus < 600)
  );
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
  const finished = (seconds: number) => seconds * 100 >= duration * 95 || duration - seconds <= 30;
  const canRestart = ({ position_s, completed }: WatchPosition) => position_s >= 30 && !completed && !finished(position_s);
  const position = save ? (playback.resume_position_s ?? 0) : 0;
  let revision = playback.revision ?? 0;
  const stored = saved?.pending;
  let pending = save && stored?.asset_id === assetId && stored.media_version === version ? stored : undefined;
  let latest: Snapshot =
    (pending || !save || saved?.localOnly || playback.revision === undefined) && saved
      ? saved.latest
      : {
          position_s: position,
          completed: position > 0 && finished(position),
          restart: false,
        };
  let sequence = 0;
  let sending = false;
  let restarting = latest.completed;
  // Older clients could persist a restart after seeking back below 30s or into the finished zone.
  if (pending?.restart && !canRestart(pending)) pending = undefined;
  if (latest.restart && !canRestart(latest)) {
    latest = { ...latest, restart: false };
    restarting = true;
  }
  let syncStopped = !save;
  let disposed = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let retryDelay = 1000;
  const active = () => session === read(SESSION);

  function persist(localOnly = syncStopped) {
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

  function matches(record: Omit<ProgressRecord, "mutation_id">) {
    return (
      record?.asset_id === assetId &&
      record.media_version === version &&
      Number.isInteger(record.revision) &&
      record.revision >= 0
    );
  }

  function matchingConflict({ status, data }: ProgressError) {
    if (status !== 409 || data?.code !== "revision_conflict") return;
    const record = data.canonical;
    if (!record || !matches(record) || record.event_id !== eventId || record.duration_s !== duration) return;
    if (!Number.isInteger(record.position_s) || record.position_s < 0 || record.position_s > duration) return;
    if (typeof record.completed === "boolean") return record;
  }

  async function flush() {
    if (syncStopped || !save || !pending || sending || retryTimer !== undefined || !active()) return;
    sending = true;
    const operation = pending;
    try {
      const record = await save(eventId, operation);
      if (!active() || !matches(record) || record.mutation_id !== operation.mutation_id) return;
      retryDelay = 1000;
      ({ revision } = record);
      if (operation.restart) latest = { ...latest, restart: false };
      pending =
        latest.position_s !== operation.position_s || latest.completed !== operation.completed || latest.restart
          ? mutation()
          : undefined;
      persist();
    } catch (error) {
      if (!active()) return;
      const failure = (error ?? {}) as ProgressError;
      const canonical = matchingConflict(failure);
      if (canonical) {
        retryDelay = 1000;
        ({ revision } = canonical);
        latest = { position_s: canonical.position_s, completed: canonical.completed, restart: false };
        restarting = canonical.completed;
        pending = undefined;
        persist();
        onConflict(canonical.completed ? 0 : canonical.position_s);
      } else if (responseStatus(failure) === 400) {
        // Only this mutation failed validation. Keep the last acknowledged revision for its successor.
        retryDelay = 1000;
        pending = latest.position_s !== operation.position_s || latest.completed !== operation.completed ? mutation() : undefined;
        persist(!pending);
      } else if (canRetry(failure) || error instanceof TypeError) {
        if (disposed) return;
        retryTimer = setTimeout(() => {
          retryTimer = undefined;
          void flush();
        }, retryDelay);
        retryDelay = Math.min(retryDelay * 2, 30000);
      } else {
        pending = undefined;
        syncStopped = true;
        persist();
      }
    } finally {
      sending = false;
    }
    if (pending) void flush();
  }

  return {
    resume: latest.completed ? 0 : latest.position_s,
    flush,
    dispose() {
      disposed = true;
      clearTimeout(retryTimer);
    },
    checkpoint(seconds: number, ended = false) {
      if (disposed || !active() || !Number.isFinite(seconds) || duration <= 0) return;
      const position_s = Math.max(0, Math.min(duration, Math.floor(seconds)));
      if (latest.completed && position_s < 30) restarting = true;
      if (latest.completed && (!restarting || position_s < 30) && !ended) return;
      const next = { position_s, completed: ended || finished(position_s) };
      const wantsRestart = restarting || latest.restart;
      latest = { ...next, restart: wantsRestart && canRestart(next) };
      restarting = wantsRestart && !latest.restart;
      if (!syncStopped && !pending) pending = mutation();
      persist();
      void flush();
    },
  };
}
