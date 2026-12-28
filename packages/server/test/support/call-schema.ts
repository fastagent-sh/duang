import openapi from "@duang-ai/api/openapi";
import { contractValidator } from "./contract";

export type ContractSchema =
  | "CallRequest"
  | "CallResult"
  | "CallProblem"
  | "CallList"
  | "ProblemDetails"
  | "DiscoverResult"
  | "InspectResult"
  | "OperationDetail"
  | "ProviderDetail";

export const validateContract = contractValidator<ContractSchema>(openapi);
