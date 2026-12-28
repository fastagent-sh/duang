import { Schema } from "effect";
import { keyName } from "./input";

export const keyBody = Schema.Struct({ name: keyName });
