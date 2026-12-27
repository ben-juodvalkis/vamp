/**
 * useFocusedClip — everything the clip editor reads about the focused
 * clip, from the existing read paths: `clipPropertiesStore` (loop,
 * markers, type), `focusedNotesStore` ← `clipRichNotesService` (the rich,
 * id-carrying notes), `clipWaveformService` (peaks), `clipSampleService`
 * and `playingClipsStore` (file path + live playhead when the focused
 * clip is the playing one), and the Drum Rack census for pad names.
 *
 * Call during component init; it owns the fetch effects. Read-only: the
 * editor's writes go through the services directly.
 */

import { session } from '$lib/stores/session.svelte';
import { clipPropertiesStore } from '$lib/stores/v6/clipPropertiesStore.svelte';
import { selectedTrackStore } from '$lib/stores/v6/selectedTrackStore.svelte';
import { playingClipsStore, type PlayingClipEntry } from '$lib/stores/v6/playingClipsStore.svelte';
import { subscribeNotesChanged } from '$lib/services/clipNotesService';
import { requestRichNotes, shouldSuppressReconcile, type RichNote } from '$lib/services/clipRichNotesService';
import { focusedNotesStore } from '$lib/stores/v6/focusedNotesStore.svelte';
import { getPeaks, type PeakData } from '$lib/services/clipWaveformService';
import { invalidateSample, peekSample, requestSample, type ClipSample } from '$lib/services/clipSampleService';
import { v3Store } from '$lib/stores/v3/normalized.svelte';
import { selectedDrumRack } from '$lib/services/deviceViewRouter.svelte';
import { parseVmMembers, padColorCss, padTileLabels, VM } from '$lib/services/drumVirtualMacros';
import { slotOfClip } from '$lib/services/clipSimilarSwap.svelte';
import { parseClipPath } from '$lib/utils/livePaths';
import { clipViewWindow, type TimeRange } from '$lib/utils/waveformPaint';
import { logger } from '$lib/utils/logger';
import { barBeats } from '../drum/padNotesStrip';
import { makeClipOnTrack, selectedInstrumentTrack } from '../drum/newClip';

const CENTRAL_BINS = 1024;

export function useFocusedClip() {
	// ── Focused clip identity ────────────────────────────────────────
	// An instrument's track with no clip of its own focused (ADR-587, a
	// melodic one ADR-588), as a Drum Rack's pad strip has it: the clip it is playing, by path; with none playing, one
	// empty bar whose first note makes the clip (`makeClip`), which it goes
	// on editing until Live's focus lands on it.
	const selectedPath = $derived(selectedTrackStore.selectedTrackPath);
	const instrumentTrack = $derived(selectedInstrumentTrack());
	let made = $state<{ trackPath: string; clipPath: string } | null>(null);
	const madePath = $derived(made && made.trackPath === selectedPath ? made.clipPath : null);
	const focusOnSelected = $derived(
		session.focusedClipIndices !== null && `tracks/${session.focusedClipIndices.track}` === selectedPath
	);
	const ownPlaying = $derived.by(() => {
		const entry = instrumentTrack ? playingClipsStore.get(instrumentTrack) : undefined;
		return entry && entry.status > 0 && entry.clipPath ? entry : undefined;
	});
	const noOwnClip = $derived.by(() => {
		if (!instrumentTrack || focusOnSelected) return false;
		// Another track's clip focused while this one plays: still that clip,
		// which is what the controls over the editor act on.
		return !ownPlaying || ownPlaying.clipPath === madePath || session.focusedClipPath === null;
	});
	const ownPath = $derived(ownPlaying?.clipPath ?? madePath);
	$effect(() => {
		if (made && (focusOnSelected || made.trackPath !== selectedPath)) made = null;
	});
	const draft = $derived(noOwnClip && ownPath === null);
	const barLength = $derived(barBeats(session.timeSignature.numerator, session.timeSignature.denominator));

	/** The clip the first note goes in, made and fired; null when no slot is empty. */
	function makeClip(): string | null {
		if (!draft || !selectedPath) return null;
		const slotPath = makeClipOnTrack(selectedPath, barLength);
		if (slotPath === null) return null;
		const path = `${slotPath}/clip`;
		focusedNotesStore.adopt(path);
		made = { trackPath: selectedPath, clipPath: path };
		return path;
	}

	/** What an unfocused clip shows: its loop, or the one bar a new one is. */
	const ownWindow = $derived<TimeRange>((ownPlaying && clipViewWindow(ownPlaying)) || { start: 0, end: barLength });
	const clipPath = $derived(noOwnClip ? ownPath : session.focusedClipPath);
	const clipIndices = $derived.by(() => {
		if (!noOwnClip) return session.focusedClipIndices;
		const ref = ownPath ? parseClipPath(ownPath) : null;
		return ref ? { track: ref.trackIndex, scene: ref.sceneIndex } : null;
	});
	const hasClip = $derived(clipPath !== null && clipIndices !== null);
	// Clip type: prefer the selected track's type (the reliable v3 signal
	// ClipCentralView itself branches on), then the playing entry's audio
	// flag, then clipPropertiesStore. `clipPropertiesStore.clipType` alone
	// is `null` for the focused clip — `is_audio_clip` is still M4L-fed and
	// `clearAll()` deliberately doesn't reseed it (see clipPropertiesStore).
	const clipType = $derived.by<'audio' | 'midi' | null>(() => {
		const tt = selectedTrackStore.trackType; // 'midi' | 'audio' | null
		if (tt === 'midi' || tt === 'audio') return tt;
		if (entryMatchesFocus && playingEntry) return playingEntry.isAudioClip ? 'audio' : 'midi';
		return clipPropertiesStore.clipType;
	});
	const isAudio = $derived(clipType === 'audio');
	const isMidi = $derived(clipType === 'midi');

	// ── Playing-clip entry for this focused clip (file path + playhead) ──
	const focusedTrackPath = $derived(clipIndices !== null ? `tracks/${clipIndices.track}` : '');

	// ── Drum Rack pad names for the gutter ───────────────────────────
	// A clip on a Drum Rack track names its lanes after the pads, with the
	// labels the pad grid wears (`padTileLabels`: the kit's shared words
	// dropped). Only when the focused clip is on the selected track, whose
	// instrument `selectedDrumRack` reads.
	const drumRackPath = $derived.by(() => {
		if (!isMidi || (!noOwnClip && focusedTrackPath !== selectedPath)) return undefined;
		return selectedDrumRack()?.rackPath;
	});
	$effect(() => {
		if (!drumRackPath) return;
		return selectedTrackStore.subscribeProperty(drumRackPath, VM.members);
	});
	const census = $derived(drumRackPath ? parseVmMembers(selectedTrackStore.propertyValue(drumRackPath, VM.members)) : null);
	const padNotes = $derived((census?.pads ?? []).map((p) => p.note));
	const padLabels = $derived.by((): Map<number, string> => {
		const out = new Map<number, string>();
		for (const [note, text] of padTileLabels(census?.pads ?? [])) if (text.label) out.set(note, text.label);
		return out;
	});
	// Each pad's chain colour, by note: a row's name, notes and velocity
	// bars wear it, as its tile in the pad grid does (2026-10-24, the
	// user's call). A pad Live left uncoloured is absent, and its row keeps
	// the track's ink.
	const padColors = $derived.by((): Map<number, string> => {
		const out = new Map<number, string>();
		for (const pad of census?.pads ?? []) {
			const css = padColorCss(pad);
			if (css) out.set(pad.note, css);
		}
		return out;
	});

	const playingEntry = $derived<PlayingClipEntry | undefined>(
		focusedTrackPath ? playingClipsStore.get(focusedTrackPath) : undefined
	);
	// Only treat the playing entry as "this clip" when its clipPath matches
	// the focused clip — otherwise the file path / playhead belong to a
	// different slot on the same track.
	const entryMatchesFocus = $derived(
		!!playingEntry && playingEntry.clipPath === clipPath && playingEntry.slotIdx >= 0
	);
	// A focused audio clip that ISN'T the track's playing (or display)
	// clip has no entry to read — another slot on the same track is
	// playing. Ask for its sample the way a session-grid cell does
	// (`clip/sample/get`), so the editor draws the clip you're looking at
	// rather than nothing. Asked again when a different clip lands in the
	// same slot — `useClipSwap`'s identity rule, off the C record.
	const focusedClipRecord = $derived.by(() => {
		const slot = clipPath ? slotOfClip(clipPath) : null;
		return slot ? v3Store.tracks.get(slot.trackPath)?.slots.get(slot.slotPath)?.clip : undefined;
	});
	let pulledSample = $state<ClipSample | null>(null);
	let lastPulledIdentity: string | null = null;
	$effect(() => {
		const path = clipPath;
		if (!path || !isAudio || entryMatchesFocus) {
			pulledSample = null;
			return;
		}
		const identity = `${path}::${focusedClipRecord?.name ?? ''}::${focusedClipRecord?.length ?? 0}`;
		if (lastPulledIdentity?.startsWith(`${path}::`) && lastPulledIdentity !== identity) {
			invalidateSample(path);
		}
		lastPulledIdentity = identity;
		const cached = peekSample(path);
		if (cached) {
			pulledSample = cached;
			return;
		}
		let cancelled = false;
		requestSample(path)
			.then((answer) => {
				if (!cancelled) pulledSample = answer;
			})
			.catch(() => {
				if (!cancelled) pulledSample = null;
			});
		return () => {
			cancelled = true;
		};
	});

	const wavFilePath = $derived(
		entryMatchesFocus && playingEntry
			? playingEntry.filePath
			: pulledSample?.isAudioClip
				? pulledSample.filePath
				: ''
	);
	// Where the file sits in clip time — what the peaks array covers.
	// `0, 0` = unknown; the draw then falls back to `[0, totalBeats]`.
	const fileStartBeats = $derived(
		entryMatchesFocus && playingEntry ? playingEntry.fileStartBeats : (pulledSample?.fileStartBeats ?? 0)
	);
	const fileEndBeats = $derived(
		entryMatchesFocus && playingEntry ? playingEntry.fileEndBeats : (pulledSample?.fileEndBeats ?? 0)
	);

	// Total beat extent the view can reach — end marker is the right edge
	// for audio, the file's own end when it runs past it; MIDI uses
	// loopEnd/endMarker too. Fall back to a small window.
	const totalBeats = $derived(
		Math.max(
			clipPropertiesStore.endMarker,
			clipPropertiesStore.loopEnd,
			clipPropertiesStore.clipLength,
			fileEndBeats,
			4
		)
	);
	// What the view may show: the clip's start and end markers — never
	// zoomed or panned past them (the user's call, 2026-10-07) — widened
	// to the loop only where it reaches past a marker, so a loop brace is
	// never off-screen. `totalBeats` above stays the brace's and the
	// waveform fallback's reach.
	// An unfocused clip's numbers are not in `clipPropertiesStore`.
	const viewStart = $derived(noOwnClip ? ownWindow.start : Math.max(0, Math.min(clipPropertiesStore.startMarker, clipPropertiesStore.loopStart)));
	const viewEnd = $derived.by(() => {
		if (noOwnClip) return ownWindow.end;
		const end = Math.max(clipPropertiesStore.endMarker, clipPropertiesStore.loopEnd);
		return end > viewStart ? end : viewStart + Math.max(clipPropertiesStore.clipLength, 4);
	});
	// No playhead on a stopped clip — only one Live is playing (or holds as
	// playing while the transport is stopped) has a position worth drawing.
	const livePosition = $derived(
		entryMatchesFocus && focusedTrackPath && playingClipsStore.liveStatus(focusedTrackPath) > 0
			? playingClipsStore.position(focusedTrackPath)
			: -1
	);

	// ── Notes (M3: rich, id-carrying channel via focusedNotesStore) ──
	// The editor reads from the rich channel (note identity is what makes
	// M4 editing possible); strip thumbnails keep the cheap blob. The
	// store is the reconcile point — a fresh pull REPLACES its id-keyed
	// map, so external edits + write rejections both land here.
	const notes = $derived<RichNote[]>(focusedNotesStore.notes);
	const notesLoadState = $derived(focusedNotesStore.loadState);

	$effect(() => {
		const path = clipPath;
		// A focus change empties the store under an unfocused clip: pull again.
		void session.focusedClipPath;
		if (!path || !isMidi) {
			focusedNotesStore.clearAll();
			return;
		}
		let cancelled = false;
		focusedNotesStore.setLoading(path);
		const fetch = () => {
			requestRichNotes(path)
				.then((result) => {
					if (cancelled) return;
					focusedNotesStore.reconcile(path, result);
				})
				.catch((err: Error) => {
					if (cancelled) return;
					logger.debug('ClipEditorView: rich notes fetch failed', {
						clipPath: path,
						error: err.message
					});
					focusedNotesStore.setError();
				});
		};
		fetch();
		// Re-pull on notes/changed — but suppress our OWN-write echo
		// (plan decision 4) so we don't reconcile against our optimistic
		// edit mid-gesture. External edits (no recent local write) re-pull.
		const release = subscribeNotesChanged(path, () => {
			if (shouldSuppressReconcile(path)) return;
			fetch();
		});
		return () => {
			cancelled = true;
			release();
		};
	});

	// ── Waveform peaks (audio) ───────────────────────────────────────
	let peakData = $state<PeakData | null>(null);
	$effect(() => {
		if (!isAudio || !wavFilePath) {
			peakData = null;
			return;
		}
		const path = wavFilePath;
		let cancelled = false;
		getPeaks(path, CENTRAL_BINS).then((data) => {
			if (cancelled) return;
			peakData = data;
		});
		return () => {
			cancelled = true;
		};
	});

	return {
		get clipPath() { return clipPath; },
		get hasClip() { return hasClip; },
		/** No clip yet: an empty bar whose first note makes one (`makeClip`). */
		get draft() { return draft; },
		/** Not Live's focused clip: its loop is not known to `clipPropertiesStore`. */
		get unfocused() { return noOwnClip; },
		get selectedTrackPath() { return selectedPath; },
		/** The clip is taking notes in: a loop being recorded. */
		get recording() { return !!focusedTrackPath && playingEntry?.clipPath === clipPath && playingClipsStore.liveStatus(focusedTrackPath) === 2; },
		makeClip,
		get clipType() { return clipType; },
		get isAudio() { return isAudio; },
		get isMidi() { return isMidi; },
		/** The clip's track plays a Drum Rack: each pitch is its own sound. */
		get isDrumRack() { return drumRackPath !== undefined; },
		/** The notes of the kit's pads; empty until its census arrives, or on any other track. */
		/** The selected track is on the bass rail: its notes start lower. */
		get isBass() { return !!selectedPath && v3Store.tracks.get(selectedPath)?.role === 'bass'; },
		get padNotes() { return padNotes; },
		get padLabels() { return padLabels; },
		get padColors() { return padColors; },
		get wavFilePath() { return wavFilePath; },
		get fileStartBeats() { return fileStartBeats; },
		get fileEndBeats() { return fileEndBeats; },
		get totalBeats() { return totalBeats; },
		get viewStart() { return viewStart; },
		get viewEnd() { return viewEnd; },
		get livePosition() { return livePosition; },
		get notes() { return notes; },
		get notesLoadState() { return notesLoadState; },
		get peakData() { return peakData; }
	};
}
