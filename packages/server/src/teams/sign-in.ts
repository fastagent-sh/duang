/**
 * The ways to sign in that are on. A mail sender turns on sign-in with a code sent to the
 * address, and invitations sent by mail.
 */
export interface SignInMethods {
  readonly emailCode: boolean;
  readonly password: boolean;
  readonly github: boolean;
  readonly google: boolean;
}
