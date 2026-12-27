import { describe, expect, test } from 'bun:test';

import { maskSecrets } from '../../src/util/mask.ts';

const PREFIX_CASES = [
	{
		masked: 'AKIA1234***',
		raw: 'AKIA1234567890ABCDEF',
	},
	{
		masked: 'AIza1234***',
		raw: 'AIza1234567890abcdefghijklmnopqrstuvwxy',
	},
	{
		masked: 'github_pat_1234***',
		raw: 'github_pat_1234567890abcdefgh',
	},
] as const;

const AUTHORIZATION_CASES = [
	{
		header: 'Authorization',
		maskedValue: 'Bearer bear***',
		rawCredential: 'bearerCredential123',
		scheme: 'Bearer',
	},
	{
		header: 'authorization',
		maskedValue: 'Basic QWxh***',
		rawCredential: 'QWxhZGRpbjpvcGVu',
		scheme: 'Basic',
	},
	{
		header: 'AUTHORIZATION',
		maskedValue: 'Token cust***',
		rawCredential: 'customCredential123',
		scheme: 'Token',
	},
] as const;

describe('credential masking formats', () => {
	test('masks standalone provider credentials and Authorization forms', () => {
		for (const { masked, raw } of PREFIX_CASES) {
			const output = maskSecrets(raw);

			expect(output).toBe(masked);
			expect(output).not.toContain(raw);
		}

		for (const { header, maskedValue, rawCredential, scheme } of AUTHORIZATION_CASES) {
			const output = maskSecrets(`${header}: ${scheme} ${rawCredential}`);

			expect(output).toContain(`${header}: ${maskedValue}`);
			expect(output).not.toContain(rawCredential);
		}
	});

	test('masks provider credentials and Authorization forms in nested objects', () => {
		for (const { masked, raw } of PREFIX_CASES) {
			const output = maskSecrets(JSON.stringify({ nested: { credential: raw } }));

			expect(output).toContain(masked);
			expect(output).not.toContain(raw);
		}

		for (const { header, maskedValue, rawCredential, scheme } of AUTHORIZATION_CASES) {
			const output = maskSecrets(
				JSON.stringify({ nested: { [header]: `${scheme} ${rawCredential}` } })
			);

			expect(output).toContain(`"${header}":"${maskedValue}"`);
			expect(output).not.toContain(rawCredential);
		}
	});

	test.each([
		['https://a.example/v1?key=S1&x=S2#t=S3', 'https://a.example/v1?key=***&x=***#t=***'],
		['https://user:S1@a.example/v1', 'https://user:***@a.example/v1'],
		['https://user:1234@a.example/v1', 'https://user:***@a.example/v1'],
		['https://user:cut-off', 'https://user:***'],
		['postgres://user:S1@a.example:5432/db', 'postgres://user:***@a.example:5432/db'],
		['http://localhost:8080/path', 'http://localhost:8080/path'],
		['http://localhost:8080,', 'http://localhost:8080,'],
		['http://[::1]:8080/path', 'http://[::1]:8080/path'],
		['https://a.example/@scope/name', 'https://a.example/@scope/name'],
	])('masks what an address carries: %s', (address, shown) => {
		expect(maskSecrets(address)).toBe(shown);
	});
});
