import { accountCommands } from "./account-commands";
import type { CommandRegistrar } from "./command";
import { completionCommands } from "./completion";
import { dataCommands } from "./data-commands";
import { skillCommands } from "./skill-commands";

export const commandRegistrars: readonly CommandRegistrar[] = [
  dataCommands,
  accountCommands,
  completionCommands,
  skillCommands,
];
