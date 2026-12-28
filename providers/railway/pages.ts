import { at, type PaginationDefinition } from "@duang-ai/engine/definition";
import { graphqlArgumentVariable } from "@duang-ai/engine/paging";
import { bodyOf } from "../input";

/**
 * The pages of a GraphQL connection under `data.<field>`: the next one is asked for `after` the
 * last cursor, using whichever variable the query binds to `after`, while `pageInfo` says there
 * is a next one.
 */
export function connectionPages(field: string): PaginationDefinition {
  return {
    next: ({ input, response }) => {
      const page = at(response.body, "data", field, "pageInfo");
      const cursor = at(page, "endCursor");
      if (
        at(page, "hasNextPage") !== true ||
        cursor === undefined ||
        cursor === null
      )
        return null;
      const body = bodyOf(input);
      const query = typeof body.query === "string" ? body.query : "";
      const variable = graphqlArgumentVariable(query, field, "after");
      if (variable === undefined) return null;
      const variables = body.variables;
      return {
        body: {
          ...body,
          variables: {
            ...(variables !== null &&
            typeof variables === "object" &&
            !Array.isArray(variables)
              ? variables
              : {}),
            [variable]: cursor,
          },
        },
      };
    },
  };
}
