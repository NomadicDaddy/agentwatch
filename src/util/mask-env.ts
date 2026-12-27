/**
 * Hides the values of environment blocks in what a finding quotes.
 *
 * A finding quotes one line, cut to a fixed length, so the quote alone doesn't tell
 * whether it comes from an `env` block. This looks at the whole file instead. It keeps the
 * first name on a line and hides everything after it, whatever it is.
 */

import type { Artifact, Finding } from '../rules/types.ts';

import { quoteLine } from '../rules/line-patterns.ts';

const MASK = '***';

/** Shorter values are only hidden in quoted lines, since they also occur in other words. */
const MIN_VALUE_LENGTH = 8;

const BLOCK_NAME = `["']?(?:env|envs|env_vars|environment)["']?`;

/** `"env": {` in JSON, `env = {` in TOML or `env: {` in YAML, up to its opening brace. */
const BRACE_BLOCK_REGEX = new RegExp(`(?<![\\w-])${BLOCK_NAME}\\s*[:=]\\s*\\{`, 'gi');

/** A TOML table such as `[env]` or `[mcp_servers.name.env]`. */
const TABLE_REGEX = new RegExp(`^\\s*\\[(?:[^\\]]*\\.)?${BLOCK_NAME}(?:\\.[^\\]]*)?\\]`, 'i');

const ANY_TABLE_REGEX = /^\s*\[[^\]]*\]\]?\s*(?:#.*)?$/;

/** A dotted TOML key such as `env.NAME = "value"`. */
const DOTTED_REGEX = new RegExp(`^\\s*(?:[\\w"'-]+\\.)*${BLOCK_NAME}\\.[\\w"'-]+\\s*=`, 'i');

/** `env:` alone on its line in YAML. */
const YAML_BLOCK_REGEX = new RegExp(`^\\s*(?:-\\s+)?${BLOCK_NAME}\\s*:\\s*(?:#.*)?$`, 'i');

/** The name at the start of a line, with its colon or equals sign. */
const NAME_REGEX = /^\s*(?:-\s+)?["']?[A-Za-z_][\w.-]*["']?\s*[:=]\s*/;

/** A quoted text; the last group is set when it's a name, not a value. */
const QUOTED_REGEX = /(["'])((?:\\.|(?!\1).)*)\1(\s*[:=])?/g;

interface MaskedFile {
	/** The file's lines with every value of an environment block hidden. */
	readonly masked: readonly string[];
	readonly raw: readonly string[];
	/** The hidden values that are long enough to look for in other texts. */
	readonly values: readonly string[];
}

/** The position of the closing brace of the block whose content begins at `start`. */
function findBlockEnd(text: string, start: number): number {
	let depth = 1;
	let quote = '';
	for (let i = start; i < text.length; i++) {
		const char = text[i];
		if (quote !== '') {
			if (char === '\\') i++;
			else if (char === quote || char === '\n') quote = '';
		} else if (char === '"' || char === "'") {
			quote = char;
		} else if (text.startsWith('//', i) || text.startsWith('/*', i)) {
			const ending = text[i + 1] === '/' ? '\n' : '*/';
			const commentEnd = text.indexOf(ending, i + 2);
			if (commentEnd < 0) return text.length;
			i = commentEnd + ending.length - 1;
		} else if (char === '{') {
			depth++;
		} else if (char === '}' && --depth === 0) {
			return i;
		}
	}
	return text.length;
}

function maskLine(line: string): string {
	if (line.trim() === '') return line;
	return `${NAME_REGEX.exec(line)?.[0] ?? ''}${MASK}`;
}

function maskBraceBlocks(text: string): string {
	let out = '';
	let done = 0;
	for (const match of text.matchAll(BRACE_BLOCK_REGEX)) {
		const start = match.index + match[0].length;
		if (start <= done) continue;
		const end = findBlockEnd(text, start);
		const body = text.slice(start, end);
		out += text.slice(done, start) + body.split('\n').map(maskLine).join('\n');
		done = end;
	}
	return out + text.slice(done);
}

/** Masks TOML tables and YAML blocks, whose values have no braces around them. */
function maskPlainBlocks(lines: readonly string[]): string[] {
	let block: 'table' | 'yaml' | null = null;
	let indent = 0;
	return lines.map((line) => {
		const depth = line.search(/\S/);
		if (block === 'table' && ANY_TABLE_REGEX.test(line)) block = null;
		if (block === 'yaml' && depth >= 0) {
			const isListItem = line[depth] === '-' && depth === indent;
			if (depth <= indent && !isListItem) block = null;
		}
		if (block !== null) return maskLine(line);
		if (TABLE_REGEX.test(line)) {
			block = 'table';
		} else if (YAML_BLOCK_REGEX.test(line)) {
			block = 'yaml';
			indent = depth;
		}
		const dotted = DOTTED_REGEX.exec(line)?.[0];
		return dotted === undefined ? line : `${dotted} ${MASK}`;
	});
}

/** The text that `quoted`, a value with its quotation marks, stands for. */
function unquote(quoted: string): string {
	try {
		return String(JSON.parse(quoted));
	} catch {
		// Single quotes and the escapes of other formats aren't JSON.
		return quoted.slice(1, -1).replace(/\\(.)/g, '$1');
	}
}

function maskFile(content: string): MaskedFile {
	const raw = content.split('\n').map((line) => line.replace(/\r$/, ''));
	const masked = maskPlainBlocks(maskBraceBlocks(raw.join('\n')).split('\n'));
	const values = new Set<string>();
	raw.forEach((line, index) => {
		const shown = masked[index] ?? '';
		if (shown === line) return;
		for (const [, mark = '', value = '', isName] of line.matchAll(QUOTED_REGEX)) {
			if (
				isName === undefined &&
				value.length >= MIN_VALUE_LENGTH &&
				!shown.includes(value)
			) {
				values.add(value).add(unquote(`${mark}${value}${mark}`));
			}
		}
	});
	return { masked, raw, values: [...values].sort((a, b) => b.length - a.length) };
}

function maskFinding(finding: Finding, file: MaskedFile): Finding {
	const index = (finding.line ?? 0) - 1;
	const line = quoteLine(file.raw[index] ?? '');
	const maskedLine = quoteLine(file.masked[index] ?? '');
	const hideValues = (text: string): string =>
		file.values.reduce((shown, value) => shown.replaceAll(value, MASK), text);
	return {
		...finding,
		...(finding.evidence === undefined
			? {}
			: { evidence: hideValues(finding.evidence.replace(line, () => maskedLine)) }),
		id: hideValues(finding.id),
		title: hideValues(finding.title),
	};
}

/**
 * Hides the environment values of `artifacts` in the evidence, id and title of their findings.
 * This runs before findings are combined, because a combined finding joins several quotes.
 */
export function maskEnvValues(
	findings: readonly Finding[],
	artifacts: readonly Artifact[]
): Finding[] {
	const contents = new Map(artifacts.map((artifact) => [artifact.path, artifact.content]));
	const files = new Map<string, MaskedFile>();
	return findings.map((finding) => {
		const content = contents.get(finding.file ?? '');
		if (finding.file === undefined || content === undefined) return finding;
		const file = files.get(finding.file) ?? maskFile(content);
		files.set(finding.file, file);
		return maskFinding(finding, file);
	});
}
