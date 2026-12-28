# AGENTS.md

A page is built of the blocks in `@duang-ai/ui/blocks/*` and the components beside them: `Page` and `PageHeader` for what it starts with, `StatusBadge` for a state, `EntityMark` for the mark of a provider or a person. Lint refuses what would go around them (`lint/*.grit`): a title of its own, a width of its own, a colour named by its value, a `Badge` made to say a state. Fix the page, not the rule; a thing a page needs that no block gives is a new block in `packages/ui`.
