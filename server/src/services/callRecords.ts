import { getDb } from "../db.js";
import type { CallEndReason } from "../types/call.js";

/**
 * Who took part in each connected call. This is the ownership record that
 * decides who may list and play a recording.
 */
export interface CallRecordDoc {
  callId: string;
  callerId: string;
  calleeId: string;
  callerName: string;
  calleeName: string;
  startedAt: Date;
  endedAt?: Date;
  endReason?: CallEndReason;
}

function callsCollection() {
  return getDb().collection<CallRecordDoc>("calls");
}

export async function ensureCallCollections(): Promise<void> {
  const calls = callsCollection();
  await calls.createIndex({ callId: 1 }, { unique: true });
  await calls.createIndex({ callerId: 1, startedAt: -1 });
  await calls.createIndex({ calleeId: 1, startedAt: -1 });
}

export async function recordCallStarted(
  doc: Omit<CallRecordDoc, "endedAt" | "endReason">,
): Promise<void> {
  await callsCollection().insertOne({ ...doc });
}

export async function recordCallEnded(
  callId: string,
  reason: CallEndReason,
): Promise<void> {
  await callsCollection().updateOne(
    { callId, endedAt: { $exists: false } },
    { $set: { endedAt: new Date(), endReason: reason } },
  );
}

/** Most recent calls the user was part of, newest first. */
export async function listCallsForUser(
  userId: string,
  limit: number,
): Promise<CallRecordDoc[]> {
  return callsCollection()
    .find(
      { $or: [{ callerId: userId }, { calleeId: userId }] },
      { projection: { _id: 0 } },
    )
    .sort({ startedAt: -1 })
    .limit(limit)
    .toArray();
}
