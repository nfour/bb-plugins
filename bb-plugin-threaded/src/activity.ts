// When each thread last did something. BB moves a thread's `updatedAt` whenever it is opened (it then equals
// `lastReadAt`), so a quiet thread you just looked at would read "now". From bb 0.51 each thread carries
// `experimental_statusChangedAt`: its last status change (a turn starting, ending or failing), which reading and
// renaming do not move. Import-free: the backend and the page both use it.

type Timed = {
  createdAt: number;
  updatedAt?: number;
  lastReadAt?: number | null;
  latestAttentionAt?: number;
  experimental_statusChangedAt?: number;
};

/**
 * A thread's last real activity: its last status change, the last time it asked for you, or an update that was not you
 * opening it. Creation when nothing else is known.
 */
export function activityAt(thread: Timed): number {
  const touched = thread.updatedAt !== undefined && thread.updatedAt !== thread.lastReadAt ? thread.updatedAt : 0;
  return Math.max(thread.experimental_statusChangedAt ?? 0, touched, thread.latestAttentionAt ?? 0, thread.createdAt);
}
