import { describe, expect, test } from 'bun:test';

import type { Finding } from '../../src/rules/types.ts';

import { maskEnvValues } from '../../src/util/mask-env.ts';

/** Quotes every line of `content` as a finding does, and joins what is left to see. */
function maskedLines(content: string): string {
	const source = { agent: 'custom', customPath: true, root: '/repository' };
	const artifact = { content, path: '/repository/file', source, type: 'mcp-config' } as const;
	const findings = content.split('\n').map((line, index): Finding => ({
		confidence: 'high',
		evidence: line.trim(),
		file: artifact.path,
		group: 'remote-capabilities',
		id: 'fixture',
		line: index + 1,
		recommendation: '',
		ruleId: 'fixture',
		score: 0,
		severity: 'info',
		signals: [],
		source,
		title: 'fixture',
	}));
	return maskEnvValues(findings, [artifact])
		.map((finding) => finding.evidence)
		.join('\n');
}

describe('maskEnvValues', () => {
	test.each([
		['YAML block', 'env:\n  A: S1\n  B: "S2"\nurl: keep', 'env:\nA: ***\nB: ***\nurl: keep'],
		[
			'YAML list',
			'env:\n- name: S1\n  value: S2\nurl: keep',
			'env:\n- name: ***\nvalue: ***\nurl: keep',
		],
		[
			'TOML inline table',
			'env = { A = "S1", B = "}S2" }\nurl = "keep"',
			'env = { A = ***}\nurl = "keep"',
		],
		['TOML dotted key', 'env.A = "S1"\nurl = "keep"', 'env.A = ***\nurl = "keep"'],
		[
			'TOML table',
			'[a."b.c".env]\nA = """S1\nS2"""\n[b]\nurl = "keep"',
			'[a."b.c".env]\nA = ***\n***\n[b]\nurl = "keep"',
		],
		[
			'block comment',
			'{"env": {\n"A": "S1", /* } */\n"B": "S2"\n},\n"url": "keep"}',
			'{"env": {\n"A": ***\n"B": ***\n},\n"url": "keep"}',
		],
		[
			'line comment',
			'{"env": {\n"A": "S1" // it\'s }\n},\n"url": "keep"}',
			'{"env": {\n"A": ***\n},\n"url": "keep"}',
		],
		[
			'brace after a comment',
			'{"env": {\n"A": "S1" //\n},\n"url": "keep"}',
			'{"env": {\n"A": ***\n},\n"url": "keep"}',
		],
		[
			'escaped quote',
			'{"env": {"A": "\\"}S1"}, "url": "keep"}',
			'{"env": {"A": ***}, "url": "keep"}',
		],
		[
			'other names',
			'{"environments": {"A": "keep"}, "my-env": {"B": "keep"}}',
			'{"environments": {"A": "keep"}, "my-env": {"B": "keep"}}',
		],
	])('%s', (_label, content, shown) => {
		expect(maskedLines(content)).toBe(shown);
	});
});
