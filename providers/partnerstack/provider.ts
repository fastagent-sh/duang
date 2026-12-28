import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// PartnerStack: a company's PartnerStack partner program as the vendor: partnerships and their tags and members, partner applications and their decisions, customers, deals and leads and their conversion, rewards, payouts, product book and products, sales cycles, groups, links, form templates and exports, through PartnerStack's Vendor API with the program's public and secret keys that an admin makes and pastes. It is the company's own program, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against PartnerStack with a credential.
// PartnerStack answers 401 for a pair of keys it does not know, which the engine reads as a refused credential by default, and 403 for what the key's access does not allow, which is not the connection's to mend. The keys are sent as HTTP Basic, the public key as the user and the secret key as the password. Names are made from the method and the path, so list-partnerships lists and get-partnerships reads one.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const partnerstack: ProviderDefinition = {
  name: "partnerstack",
  meta: {
    title: "PartnerStack",
    topics: ["gtm"],
    kind: "app",
    logo,
    summary:
      "A company's PartnerStack program: partnerships, applications, customers, deals, leads, rewards, payouts, products and sales cycles.",
    homepage: "https://partnerstack.com",
    documentation: "https://docs.partnerstack.com/reference",
    ask: [
      {
        say: "Approve the pending application from Ana's agency.",
        operation: "update-applications-decision",
      },
      {
        say: "Which partners earned a reward this month?",
        operation: "list-rewards",
      },
      {
        say: "Add a customer that signed up through a partner's link.",
        operation: "create-customers",
      },
    ],
    limits: [
      "A reward or a payout created is owed to a real partner, and a paid one cannot be undone.",
      "Approving or declining an application tells the applicant.",
      "It cannot make or read API keys, or reach another vendor's program.",
    ],
    keySource: {
      url: "https://app.partnerstack.com/settings/integrations",
      steps: [
        "Open Settings, then Integrations, then API keys.",
        "Create a public and secret key pair.",
        "Copy both keys; PartnerStack shows the secret key once.",
      ],
    },
  },
  hosts: ["https://api.partnerstack.com/api"],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      { name: "publicKey", secret: false, label: "Public key" },
      { name: "secretKey", secret: true, label: "Secret key" },
    ],
    inject: [{ in: "basic", username: "{publicKey}", password: "{secretKey}" }],
  },
  failure,
  operations: operationsOf(generated),
};
