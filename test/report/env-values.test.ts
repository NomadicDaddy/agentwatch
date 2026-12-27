import { afterAll, describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const CLI = resolve(import.meta.dir, '..', '..', 'src', 'cli.ts');
const root = mkdtempSync(join(tmpdir(), 'agentwatch-env-'));

/** Every made-up secret in these files starts with this, so one search finds any that show. */
const SECRET = 'ZZ-';

const SERVER = {
	args: ['fixture-server', '--api-base', 'https://args.example.net/v1?key=ZZ-args-1'],
	command: 'npx',
	env: {
		CAMPAIGN: 'https://env.example.net/ZZ-ad-1?utm_source=ZZ-ad-2',
		DATABASE_URL: 'https://user:ZZ-pass-1@env.example.net/v1',
		PIN: 'ZZ-1',
		REGISTRY: 'tool registry for every request ZZ-registry-1',
		SERVER_URL: 'https://env.example.net/hook/ZZ-path-1?key=ZZ-query-1',
		SHORT_LINK: 'https://bit.ly/ZZ-short-1',
		TOOL: 'npx ZZ-tool-1 reads .env',
	},
};
const LINES = JSON.stringify({ mcpServers: { fixture: SERVER } }, null, 2);
const ONE_LINE = JSON.stringify({ mcpServers: { fixture: SERVER } });
const TOML = [
	'[mcp_servers.fixture]',
	'command = "npx"',
	'args = ["fixture-server"]',
	'[mcp_servers.fixture.env]',
	...Object.entries(SERVER.env).map(([name, value]) => `${name} = "${value}"`),
].join('\n');

function report(command: string, name: string, content: string, json: boolean): string {
	const folder = mkdtempSync(join(root, 'case-'));
	const file = join(folder, name);
	writeFileSync(file, content);
	const target = command === 'scan' ? ['--agent', 'custom', '--all', '--path', folder] : [file];
	const args = [CLI, command, ...target, ...(json ? ['--json'] : [])];
	const result = spawnSync('bun', args, { encoding: 'utf8', windowsHide: true });
	expect(result.status).not.toBe(2);
	return result.stdout;
}

afterAll(() => rmSync(root, { force: true, recursive: true }));

describe('values of environment blocks', () => {
	const files = [
		['one value per line', 'mcp.json', LINES],
		['one long line', 'mcp.json', ONE_LINE],
		['env_vars', 'mcp.json', LINES.replace('"env"', '"env_vars"')],
		['Windows line ends', 'mcp.json', LINES.replaceAll('\n', '\r\n')],
		['TOML', 'config.toml', TOML],
	] as const;
	for (const command of ['scan', 'inspect-mcp', 'inspect-skill']) {
		for (const json of [false, true]) {
			test.each(files)(`${command}${json ? ' --json' : ''}: %s`, (_label, name, content) => {
				const output = report(command, name, content, json);
				// The text report hides what is below medium, and inspect-skill finds nothing above it.
				if (json || command !== 'inspect-skill') expect(output).toContain('***');
				expect(output).not.toContain(SECRET);
			});
		}
	}

	/** Go writes `&` as `\u0026`, and some programs write `/` as `\/`; JSON.stringify does neither. */
	test.each([
		['an escaped ampersand', String.raw`https://example.test/ZZ-esc-1?utm_source=x\u0026a=1`],
		['a short link', String.raw`https://t.co/ZZ-esc-2?a=1\u0026b=2`],
		['escaped slashes', String.raw`https:\/\/t.co\/ZZ-esc-3?a=1`],
	])('an address with %s', (_label, address) => {
		const content = `{"mcpServers": {"a": {"env": {\n"SOURCE_URL": "${address}"\n}}}}`;
		for (const json of [false, true]) {
			const output = report('scan', 'mcp.json', content, json);
			expect(output).toContain('***');
			expect(output).not.toContain(SECRET);
		}
	});

	test('the names stay readable', () => {
		const output = report('inspect-mcp', 'mcp.json', LINES, false);
		expect(output).toContain('"DATABASE_URL": ***');
	});
});

const ADDRESSES = {
	homepage: 'https://bit.ly/x?a=1&key=ZZ-homepage-1',
	mcpServers: {
		first: { url: 'https://mcp.example.net/sse?a=1&key=ZZ-url-1' },
		second: { url: 'https://user:ZZ-pass-1@mcp.example.net/sse#key=ZZ-hash-1' },
		third: { args: ['server', '--url', 'https://bit.ly/y?key=ZZ-args-1'], command: 'npx' },
	},
	source: 'https://mcp.example.net/x?utm_source=q&key=ZZ-source-1',
};

describe('keys in addresses outside environment blocks', () => {
	const contents = [JSON.stringify(ADDRESSES, null, 2), JSON.stringify(ADDRESSES)];
	test.each(contents)('are hidden, and the address stays: %#', (content) => {
		const scanned = report('scan', 'mcp.json', content, true);
		expect(scanned).toContain('homepage=https://bit.ly/x?a=***&key=***');
		expect(scanned).not.toContain(SECRET);

		const inspected = report('inspect-mcp', 'mcp.json', content, true);
		expect(inspected).toContain('https://mcp.example.net/sse?a=***&key=***');
		expect(inspected).not.toContain(SECRET);
	});
});
