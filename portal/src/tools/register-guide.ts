import { mcpToolTitle } from '../mcp-tool-titles'
import { getTool } from './index'
import { listedSchema, MCP_EXAMPLES, MCP_TEXT, registryName } from './mcp-listing'

/** For a validated, published register name. Keep the public schemas and examples in one place. */
export function registerGuide(name: string) {
  const tool = getTool(registryName(name))!
  const text = MCP_TEXT[tool.name]
  return {
    register: name,
    title: text?.title ?? mcpToolTitle(name),
    description: text?.description ?? tool.description,
    arguments: listedSchema({ ...tool.inputSchema, examples: undefined }),
    examples: (MCP_EXAMPLES[tool.name] ?? tool.inputSchema.examples ?? []).slice(0, 3)
      .map(example => ({ register: name, arguments: example })),
  }
}
