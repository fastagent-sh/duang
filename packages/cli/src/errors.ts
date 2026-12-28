/** The command line was not used as the command is: it says how, and the command is not run. */
export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UsageError";
  }
}
