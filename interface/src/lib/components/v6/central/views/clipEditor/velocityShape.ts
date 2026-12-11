/**
 * The note editor's two velocity sliders (ADR-561), as pure math: Even
 * draws every velocity toward their average (or pushes them apart), Level
 * moves them all up or down. Both read the velocities captured when the
 * finger landed, so a drag is one reshaping of that set, never one
 * compounding on its own last frame.
 *
 * On a Drum Rack each pitch is its own sound, so Even draws each note
 * toward its own pitch's average (`perPitch`); anywhere else toward the
 * average of every note shown.
 */

import { VELOCITY_MAX } from './noteStyle';

export interface VelocityMember {
	noteId: number;
	pitch: number;
	velocity: number;
}

function clampVelocity(v: number): number {
	return Math.max(1, Math.min(VELOCITY_MAX, Math.round(v)));
}

export function averageVelocity(members: VelocityMember[]): number {
	if (members.length === 0) return 0;
	return members.reduce((sum, m) => sum + m.velocity, 0) / members.length;
}

/**
 * Even: `amount` in -1..1. Up to 1 draws each velocity toward the average
 * (1 = every note at the average); down to -1 pushes each away from it,
 * doubling every note's distance from the average at -1. With `perPitch`
 * the average is each note's own pitch's (a Drum Rack's pads), so a kick
 * evens toward the kicks and never toward the hats.
 */
export function evenedVelocities(
	members: VelocityMember[],
	amount: number,
	perPitch = false
): VelocityMember[] {
	const a = Math.max(-1, Math.min(1, amount));
	const spread = 1 - a; // 0 at full even, 2 at full spread
	const averages = new Map<number, number>();
	if (perPitch) {
		const byPitch = new Map<number, VelocityMember[]>();
		for (const m of members) {
			const row = byPitch.get(m.pitch);
			if (row) row.push(m);
			else byPitch.set(m.pitch, [m]);
		}
		for (const [pitch, row] of byPitch) averages.set(pitch, averageVelocity(row));
	}
	const all = averageVelocity(members);
	return members.map((m) => {
		const avg = perPitch ? averages.get(m.pitch)! : all;
		return { noteId: m.noteId, pitch: m.pitch, velocity: clampVelocity(avg + (m.velocity - avg) * spread) };
	});
}

/** Level: add `offset` velocity steps to every note, held to 1..127. */
export function leveledVelocities(members: VelocityMember[], offset: number): VelocityMember[] {
	return members.map((m) => ({ ...m, velocity: clampVelocity(m.velocity + offset) }));
}
