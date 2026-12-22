/**
 * Cache tags for the cached reads in `screen-data.ts`. `/api/sync` expires `SNAPSHOT_TAG` after storing a snapshot;
 * the ideas actions and `add_idea` expire `IDEAS_TAG`. Between those writes the screen reads nothing from Postgres.
 */
export const SNAPSHOT_TAG = "snapshot";
export const IDEAS_TAG = "ideas";
/** The owner's answers and comments: their actions and `/api/sync` (what Plania did with them) expire it. */
export const ANSWERS_TAG = "answers";
