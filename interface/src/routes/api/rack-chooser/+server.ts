/**
 * `GET /api/rack-chooser?name=<rack name>`: what picks the rack's chains,
 * from every preset file of that name (ADR-589): `{ files: RackChooserFile[] }`.
 * See `$lib/server/rackChooserFile`.
 */
import { json, type RequestHandler } from '@sveltejs/kit';
import { rackChooserFiles } from '$lib/server/rackChooserFile';

export const GET: RequestHandler = ({ url }) =>
	json({ files: rackChooserFiles(url.searchParams.get('name') ?? '') }, { headers: { 'cache-control': 'no-store' } });
