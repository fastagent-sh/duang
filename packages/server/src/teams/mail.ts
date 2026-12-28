import { Schema } from "effect";

export interface MailMessage {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html?: string;
}

export interface MailSender {
  send(message: MailMessage): Promise<void>;
}

export const MailFailureSchema = Schema.Literals([
  "authentication",
  "rejected",
  "throttled",
  "unavailable",
]);
export type MailFailure = typeof MailFailureSchema.Type;

/**
 * What an operator needs to tell a misconfigured account from a refused message or an outage.
 * It carries nothing from the provider's response or the message, which can name recipients.
 */
export class MailDeliveryError extends Schema.TaggedError<
  MailDeliveryError,
  { readonly brand: unique symbol }
>()("MailDeliveryError", {
  reason: MailFailureSchema,
  /** The provider's short error type, when it sent one. */
  code: Schema.optionalKey(Schema.String),
}) {
  override get message(): string {
    return `Mail delivery failed: ${this.reason}`;
  }
}
