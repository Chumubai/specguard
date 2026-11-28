import { and, desc, eq } from "drizzle-orm";
import type { AppDb } from "../db/client";
import {
  llmSettings,
  settingsEvents,
  type LlmSetting,
  type SettingsEvent,
} from "../db/schema";
import type { SettingsEventType } from "../domain/constants";

/** 用户 LLM 配置与设置审计。只在这里碰 llm_settings / settings_events 两张表。 */

export function getLlmSetting(db: AppDb, userId: string): LlmSetting | undefined {
  return db.select().from(llmSettings).where(eq(llmSettings.userId, userId)).get();
}

export function upsertLlmSetting(
  db: AppDb,
  input: {
    userId: string;
    preset: string;
    model: string;
    apiKeyCipher: string;
    keyHint: string;
    now: number;
  },
): void {
  db.insert(llmSettings)
    .values({
      userId: input.userId,
      preset: input.preset,
      model: input.model,
      apiKeyCipher: input.apiKeyCipher,
      keyHint: input.keyHint,
      createdAt: input.now,
      updatedAt: input.now,
    })
    .onConflictDoUpdate({
      target: llmSettings.userId,
      set: {
        preset: input.preset,
        model: input.model,
        apiKeyCipher: input.apiKeyCipher,
        keyHint: input.keyHint,
        updatedAt: input.now,
      },
    })
    .run();
}

export function deleteLlmSetting(db: AppDb, userId: string): boolean {
  const result = db.delete(llmSettings).where(eq(llmSettings.userId, userId)).run();
  return result.changes > 0;
}

export function logSettingsEvent(
  db: AppDb,
  input: {
    userId: string;
    type: SettingsEventType;
    payload?: unknown;
    now: number;
  },
): void {
  db.insert(settingsEvents)
    .values({
      id: crypto.randomUUID(),
      userId: input.userId,
      type: input.type,
      payload: input.payload === undefined ? null : JSON.stringify(input.payload),
      createdAt: input.now,
    })
    .run();
}

export function listSettingsEvents(
  db: AppDb,
  userId: string,
  limit = 20,
): SettingsEvent[] {
  return db
    .select()
    .from(settingsEvents)
    .where(and(eq(settingsEvents.userId, userId)))
    .orderBy(desc(settingsEvents.createdAt))
    .limit(limit)
    .all();
}
