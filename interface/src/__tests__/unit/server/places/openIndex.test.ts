import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openIndex } from '$lib/server/places/indexScan';
import { liveIndexFixture } from '../../../helpers/liveIndexFixture';

let dir: string;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'live-index-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** An index file, altered by `sql`. */
function index(sql: string): string {
	const file = join(dir, 'Live-files-1.db');
	const f = liveIndexFixture(file);
	f.db.exec(sql);
	f.db.close();
	return file;
}

describe('openIndex', () => {
	it('opens an index of a schema number never seen, new columns and all', () => {
		const h = openIndex(index('UPDATE version SET schema = 99999; ALTER TABLE files ADD COLUMN brand_new INTEGER;'));
		expect(h.schema).toBe(99999);
		h.db.close();
	});
	it('refuses one that lost a column or a table it reads, and names it', () => {
		expect(() => openIndex(index('ALTER TABLE files RENAME COLUMN device_id TO dev; DROP TABLE vfolders;'))).toThrow(/files\.device_id, vfolders/);
	});
	it('refuses one whose file types are written another way', () => {
		expect(() => openIndex(index('UPDATE files SET file_type = 7;'))).toThrow(/no folder/);
	});
});
