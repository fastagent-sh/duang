import { ConnectionLinkBodySchema } from "@duang-ai/api/management";
import { Schema } from "effect";
import { connectionName } from "../name";

export const connectionLinkBody = ConnectionLinkBodySchema;

// What is pasted is a set of named strings; which names are right is the provider's to say.
export const apiKeyBody = Schema.Struct({
  secret: Schema.Record(
    Schema.String,
    Schema.String.check(Schema.isMaxLength(8192)),
  ),
  name: Schema.optionalKey(connectionName),
});
