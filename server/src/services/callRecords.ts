import { MongoServerError } from "mongodb";
import { getDb } from "../db.js";
import type {
  CallEndReason,
  CallMedia,
  CallOutcome,
  CallStatus,
} from "../types/call.js";

/**
 * Every call attempt, from ringing to how it ended. It is both the call
 * history and the ownership record that decides who may list and play a
 * recording: only callerId and calleeId.
 */
export interface CallRecordDoc {
  callId: string;
  callerId: string;
  calleeId: string;
  callerName: string;
  calleeName: string;
  /** Voice or video. Missing on calls saved before video calls: voice. */
  media?: CallMedia;
  /** When ringing began. Records saved before call history: when it was answered. */
  startedAt: Date;
  answeredAt?: Date;
  endedAt?: Date;
  endReason?: CallEndReason;
  status: CallStatus;
}

export type CallParticipants = Pick<
  CallRecordDoc,
  | "callId"
  | "callerId"
  | "calleeId"
  | "callerName"
  | "calleeName"
  | "media"
  | "startedAt"
>;

function callsCollection() {
  return getDb().collection<CallRecordDoc>("calls");
}

function isDuplicateKey(err: unknown): boolean {
  return err instanceof MongoServerError && err.code === 11000;
}

/**
 * Indexes, plus two one-off repairs that run at startup:
 * - records from before call history (no status) were all answered calls;
 * - calls still marked ringing/connected were cut off by a crash, since this
 *   single server process holds every live call and none exist yet.
 *   (Running several instances would need this sweep to be per instance.)
 */
export async function ensureCallCollections(): Promise<void> {
  const calls = callsCollection();
  await calls.createIndex({ callId: 1 }, { unique: true });
  await calls.createIndex({ callerId: 1, startedAt: -1 });
  await calls.createIndex({ calleeId: 1, startedAt: -1 });

  const legacy = await calls.updateMany({ status: { $exists: false } }, [
    { $set: { status: "completed", answeredAt: "$startedAt" } },
  ]);
  if (legacy.modifiedCount > 0) {
    console.log(`[calls] marked ${legacy.modifiedCount} older call(s) completed`);
  }

  const now = new Date();
  const ringing = await calls.updateMany(
    { status: "ringing" },
    { $set: { status: "missed", endReason: "shutdown", endedAt: now } },
  );
  const connected = await calls.updateMany(
    { status: "connected" },
    { $set: { status: "failed", endReason: "shutdown" } },
  );
  const cut = ringing.modifiedCount + connected.modifiedCount;
  if (cut > 0) {
    console.log(`[calls] closed ${cut} call(s) left open by a previous run`);
  }
}

export async function recordCallRinging(doc: CallParticipants): Promise<void> {
  try {
    await callsCollection().insertOne({ ...doc, status: "ringing" });
  } catch (err) {
    // The end-of-call upsert got there first: nothing to do.
    if (!isDuplicateKey(err)) throw err;
  }
}

export async function recordCallAnswered(
  callId: string,
  answeredAt: Date,
  media: CallMedia,
): Promise<void> {
  // media: a video call answered voice only is saved as a voice call.
  await callsCollection().updateOne(
    { callId, status: "ringing" },
    { $set: { status: "connected", answeredAt, media } },
  );
}

/**
 * Writes the final state. Upserts with the participants, so the call is
 * recorded (and its recording listed) even if the earlier writes failed.
 */
export async function recordCallEnded(
  doc: CallParticipants & {
    answeredAt?: Date;
    endedAt: Date;
    outcome: CallOutcome;
    endReason: CallEndReason;
  },
): Promise<void> {
  const { answeredAt, endedAt, outcome, endReason, media, ...participants } = doc;
  await callsCollection().updateOne(
    { callId: doc.callId },
    {
      $setOnInsert: participants,
      $set: {
        ...(media ? { media } : {}),
        status: outcome,
        endReason,
        endedAt,
        ...(answeredAt ? { answeredAt } : {}),
      },
    },
    { upsert: true },
  );
}

/**
 * Most recent calls the user was part of, newest first. With answeredOnly,
 * just the calls that can have a recording.
 */
export async function listCallsForUser(
  userId: string,
  limit: number,
  options: { answeredOnly?: boolean } = {},
): Promise<CallRecordDoc[]> {
  return callsCollection()
    .find(
      {
        $or: [{ callerId: userId }, { calleeId: userId }],
        ...(options.answeredOnly ? { answeredAt: { $exists: true } } : {}),
      },
      { projection: { _id: 0 } },
    )
    .sort({ startedAt: -1 })
    .limit(limit)
    .toArray();
}
