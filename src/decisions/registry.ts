import { basics } from "./basics";
import { bridge } from "./bridge";
import { buildContext } from "./context";
import { freedom } from "./freedom";
import { goals } from "./goals";
import { investing } from "./investing";
import type { Plan } from "../plan";
import { legacy } from "./legacy";
import { saving } from "./saving";
import { socialSecurity } from "./social-security";
import type { Decision, DecisionContext, StageId, StageModule } from "./types";
import { withdrawals } from "./withdrawals";

/*
 * The decisions a household works through with an advisor, in the order they depend on each
 * other: one module per stage. Each offers options, prices them with the projection where it can,
 * recommends one against the household's objective, and says what would change that answer. A
 * recorded decision keeps what it rested on, so the app can say when it's worth another look.
 */

/** In the order to take them. */
const MODULES: StageModule[] = [basics, goals, freedom, bridge, saving, socialSecurity, withdrawals, investing, legacy];

export const STAGES: { id: StageId; title: string; heading: string; lead: string }[] = MODULES.map(({ id, title, heading, lead }) => ({ id, title, heading, lead }));

/** The decisions open to this household, from a context already worked out. */
export const decisionsIn = (ctx: DecisionContext): Decision[] => MODULES.flatMap((m) => m.decide(ctx));

/** The decisions open to this household today, in the order to take them. */
export const decisionsFor = (plan: Plan, today: Date = new Date()): Decision[] => decisionsIn(buildContext(plan, today));
