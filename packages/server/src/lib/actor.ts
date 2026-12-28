/** Who acts for a team: a signed-in member, or an agent holding one of the team's keys. */
export type Actor =
  | {
      readonly kind: "member";
      readonly teamId: string;
      readonly userId: string;
    }
  | { readonly kind: "key"; readonly teamId: string; readonly keyId: string };

export type MemberActor = Extract<Actor, { kind: "member" }>;

/** How a record names who did something: the user, or `key:<id>` for a team key. */
export function actorRef(actor: Actor): string {
  return actor.kind === "member" ? actor.userId : `key:${actor.keyId}`;
}
