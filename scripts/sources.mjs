// The source folders every static check reads: each app's, and what the apps share.
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const SOURCES = ["apps", "packages"].flatMap((group) => readdirSync(group).map((name) => join(group, name, "src"))).filter((dir) => existsSync(dir));
