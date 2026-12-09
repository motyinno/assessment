/**
 * Client-safe registry of contest days: meta and build only. Quizzes (with the
 * answers) are registered separately in ../quiz-server.ts.
 */
import type { BuildDef, DayMeta } from "../types";
import { day01Meta } from "./day01/meta";
import { day01Build } from "./day01/build";
import { day02Meta } from "./day02/meta";
import { day02Build } from "./day02/build";
import { day03Meta } from "./day03/meta";
import { day03Build } from "./day03/build";
import { day04Meta } from "./day04/meta";
import { day04Build } from "./day04/build";
import { day05Meta } from "./day05/meta";
import { day05Build } from "./day05/build";
import { day06Meta } from "./day06/meta";
import { day06Build } from "./day06/build";
import { day07Meta } from "./day07/meta";
import { day07Build } from "./day07/build";
import { day08Meta } from "./day08/meta";
import { day08Build } from "./day08/build";
import { day09Meta } from "./day09/meta";
import { day09Build } from "./day09/build";
import { day10Meta } from "./day10/meta";
import { day10Build } from "./day10/build";

export interface DayContent {
  meta: DayMeta;
  build: BuildDef;
}

export const DAY_CONTENT: Record<number, DayContent> = {
  1: { meta: day01Meta, build: day01Build },
  2: { meta: day02Meta, build: day02Build },
  3: { meta: day03Meta, build: day03Build },
  4: { meta: day04Meta, build: day04Build },
  5: { meta: day05Meta, build: day05Build },
  6: { meta: day06Meta, build: day06Build },
  7: { meta: day07Meta, build: day07Build },
  8: { meta: day08Meta, build: day08Build },
  9: { meta: day09Meta, build: day09Build },
  10: { meta: day10Meta, build: day10Build },
};

export const dayContent = (day: number): DayContent | null => DAY_CONTENT[day] ?? null;
