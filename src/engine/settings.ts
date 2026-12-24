import { z } from 'zod';

export const minSeats = 2;
export const maxSeats = 8;
export const languages = ['en', 'hu'] as const;
export type Language = typeof languages[number];
export const fullSettings = z.object({
  language: z.enum(languages),
  /** Seconds to choose an action. */
  chooseSeconds: z.number().int().min(30).max(180),
  /** One player may be told to kill another. Needs four players. */
  killGoals: z.boolean(),
}).strict();
export const partialSettings = fullSettings.partial();
export type Settings = z.infer<typeof fullSettings>;
export const defaultSettings: Settings = { language: 'en', chooseSeconds: 75, killGoals: true };
