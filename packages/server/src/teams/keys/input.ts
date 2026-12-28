import { boundedName } from "../../lib/bounded-name";

export const KEY_NAME_MAX = 32;

export const keyName = boundedName(KEY_NAME_MAX);
