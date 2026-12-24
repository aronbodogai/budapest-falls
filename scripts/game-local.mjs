import { readFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const settings = JSON.parse(readFileSync(new URL('../.mcp.json', import.meta.url), 'utf8'));
const [name = 'list', ...values] = process.argv.slice(2);
const client = new Client({ name: 'game-local-cli', version: '1.0.0' });
const transport = new StreamableHTTPClientTransport(new URL(settings.mcpServers['game-local'].url));
try {
  await client.connect(transport);
  if (name === 'list') {
    console.log(JSON.stringify((await client.listTools()).tools, null, 2));
  } else {
    const tools = (await client.listTools()).tools;
    const tool = tools.find(item => item.name === name);
    if (!tool) throw new Error('Unknown MCP tool. Run npm run game-local -- list.');
    const args = {};
    for (const value of values) {
      const separator = value.indexOf('=');
      if (separator <= 0) throw new Error('Arguments must use key=value.');
      const path = value.slice(0, separator).split('.');
      const raw = value.slice(separator + 1);
      let properties = tool.inputSchema.properties;
      let target = args;
      for (const [index, key] of path.entries()) {
        const schema = properties && Object.hasOwn(properties, key) ? properties[key] : undefined;
        if (!schema) throw new Error('Unknown argument ' + path.join('.') + ' for ' + name);
        if (index === path.length - 1) target[key] = schema.type === 'string' ? raw : JSON.parse(raw);
        else {
          properties = schema.properties;
          target[key] ??= {};
          target = target[key];
        }
      }
    }
    const result = await client.callTool({ name, arguments: args });
    console.log(JSON.stringify(result.structuredContent ?? result.content));
    if (result.isError) {
      for (const part of result.content) if (part.type === 'text') console.error(part.text);
      process.exitCode = 1;
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await client.close();
}
