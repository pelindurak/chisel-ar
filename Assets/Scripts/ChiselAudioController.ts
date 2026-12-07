/**
 * ChiselAudioController
 *
 * Owns: all Chisel audio playback. Creates one child SceneObject + AudioComponent per
 *   sound under its own SceneObject (authored root "ChiselMain"), plays the looping
 *   background music bed, and exposes one-shot SFX trigger methods.
 * @inputs: sfxVolume (number, 0.9), musicVolume (number, 0.25)
 * Produces: playChiselPop, playMarkTick, playRestoreWhoosh, playModeClick, playCheckWrong,
 *   playPuzzleSummon, playSolveFanfare (all void, no args).
 * Must not: call into sibling components, subscribe to sibling events, or touch any
 *   SceneObject other than its own children. Never throws from a play* method.
 */
import { chiselLog } from "./ChiselSceneContracts";

@component
export class ChiselAudioController extends BaseScriptComponent {
  @input
  @hint("Volume for one-shot sound effects (0..1)")
  sfxVolume: number = 0.9;

  @input
  @hint("Volume for the looping background music (0..1)")
  musicVolume: number = 0.25;

  // The pop and its pitch variants (-3, -1.5, +1.5, +3 semitones); one is played at random.
  private readonly trackChiselPops: AudioTrackAsset[] = [
    requireAsset("../GeneratedSFX/ChiselPop_m3.wav") as AudioTrackAsset,
    requireAsset("../GeneratedSFX/ChiselPop_m15.wav") as AudioTrackAsset,
    requireAsset("../GeneratedSFX/ChiselPop.wav") as AudioTrackAsset,
    requireAsset("../GeneratedSFX/ChiselPop_p15.wav") as AudioTrackAsset,
    requireAsset("../GeneratedSFX/ChiselPop_p3.wav") as AudioTrackAsset,
  ];
  private readonly trackMarkTick: AudioTrackAsset = requireAsset("../GeneratedSFX/MarkTick.wav") as AudioTrackAsset;
  private readonly trackRestoreWhoosh: AudioTrackAsset = requireAsset("../GeneratedSFX/RestoreWhoosh.wav") as AudioTrackAsset;
  private readonly trackModeClick: AudioTrackAsset = requireAsset("../GeneratedSFX/ModeClick.wav") as AudioTrackAsset;
  private readonly trackCheckWrong: AudioTrackAsset = requireAsset("../GeneratedSFX/CheckWrong.wav") as AudioTrackAsset;
  private readonly trackPuzzleSummon: AudioTrackAsset = requireAsset("../GeneratedSFX/PuzzleSummon.wav") as AudioTrackAsset;
  private readonly trackSolveFanfare: AudioTrackAsset = requireAsset("../GeneratedSFX/SolveFanfare.wav") as AudioTrackAsset;
  private readonly trackBackgroundMusic: AudioTrackAsset = requireAsset("../GeneratedSFX/BackgroundMusic.wav") as AudioTrackAsset;

  private chiselPops: (AudioComponent | null)[] = [];
  private lastPop = -1;
  private markTick: AudioComponent | null = null;
  private restoreWhoosh: AudioComponent | null = null;
  private modeClick: AudioComponent | null = null;
  private checkWrong: AudioComponent | null = null;
  private puzzleSummon: AudioComponent | null = null;
  private solveFanfare: AudioComponent | null = null;
  private music: AudioComponent | null = null;

  private musicDipEvent: DelayedCallbackEvent | null = null;

  private static readonly FANFARE_DUCK_FACTOR = 0.5; // -6 dB under the fanfare
  private static readonly FANFARE_DUCK_SECONDS = 3.5;

  onAwake(): void {
    const sfx = this.clamp01(this.sfxVolume);
    const mus = this.clamp01(this.musicVolume);

    this.chiselPops = this.trackChiselPops.map((t, i) =>
      this.makeAudio("SFX_ChiselPop_" + i, t, sfx, Audio.PlaybackMode.LowLatency)
    );
    this.markTick = this.makeAudio("SFX_MarkTick", this.trackMarkTick, sfx, Audio.PlaybackMode.LowLatency);
    this.restoreWhoosh = this.makeAudio("SFX_RestoreWhoosh", this.trackRestoreWhoosh, sfx, Audio.PlaybackMode.LowLatency);
    this.modeClick = this.makeAudio("SFX_ModeClick", this.trackModeClick, sfx, Audio.PlaybackMode.LowLatency);
    this.checkWrong = this.makeAudio("SFX_CheckWrong", this.trackCheckWrong, sfx, Audio.PlaybackMode.LowLatency);
    this.puzzleSummon = this.makeAudio("SFX_PuzzleSummon", this.trackPuzzleSummon, sfx, Audio.PlaybackMode.LowLatency);
    this.solveFanfare = this.makeAudio("SFX_SolveFanfare", this.trackSolveFanfare, sfx, Audio.PlaybackMode.LowLatency);
    this.music = this.makeAudio("Music_Background", this.trackBackgroundMusic, mus, Audio.PlaybackMode.LowPower);

    // Fanfare music-dip restore timer (own event, bound in onAwake).
    this.musicDipEvent = this.createEvent("DelayedCallbackEvent") as DelayedCallbackEvent;
    this.musicDipEvent.bind(() => {
      if (this.music) {
        this.music.volume = this.clamp01(this.musicVolume);
      }
    });

    // Looping background bed — own child component, started immediately.
    if (this.music) {
      try {
        this.music.play(-1);
      } catch (e) {
        chiselLog("audio_music_play_failed", { error: "" + e });
      }
    }
    chiselLog("audio_ready", { sfxVolume: sfx, musicVolume: mus });
  }

  playChiselPop(): void {
    // Random variant, never the same one twice in a row.
    const n = this.chiselPops.length;
    if (n === 0) {
      return;
    }
    let i = Math.floor(Math.random() * n);
    if (n > 1 && i === this.lastPop) {
      i = (i + 1 + Math.floor(Math.random() * (n - 1))) % n;
    }
    this.lastPop = i;
    this.playOneShot(this.chiselPops[i], "ChiselPop");
  }

  playMarkTick(): void {
    this.playOneShot(this.markTick, "MarkTick");
  }

  playRestoreWhoosh(): void {
    this.playOneShot(this.restoreWhoosh, "RestoreWhoosh");
  }

  playModeClick(): void {
    this.playOneShot(this.modeClick, "ModeClick");
  }

  playCheckWrong(): void {
    this.playOneShot(this.checkWrong, "CheckWrong");
  }

  playPuzzleSummon(): void {
    this.playOneShot(this.puzzleSummon, "PuzzleSummon");
  }

  playSolveFanfare(): void {
    this.playOneShot(this.solveFanfare, "SolveFanfare");
    if (this.music && this.musicDipEvent) {
      this.music.volume = this.clamp01(this.musicVolume) * ChiselAudioController.FANFARE_DUCK_FACTOR;
      this.musicDipEvent.reset(ChiselAudioController.FANFARE_DUCK_SECONDS);
    }
  }

  private makeAudio(
    name: string,
    track: AudioTrackAsset,
    volume: number,
    mode: Audio.PlaybackMode
  ): AudioComponent | null {
    if (!track) {
      chiselLog("audio_track_missing", { name: name });
      return null;
    }
    const obj = global.scene.createSceneObject(name);
    obj.setParent(this.getSceneObject());
    const audio = obj.createComponent("Component.AudioComponent") as AudioComponent;
    audio.audioTrack = track;
    audio.volume = volume;
    try {
      audio.playbackMode = mode;
    } catch (e) {
      chiselLog("audio_playback_mode_failed", { name: name, error: "" + e });
    }
    return audio;
  }

  private playOneShot(audio: AudioComponent | null, name: string): void {
    if (!audio) {
      return;
    }
    try {
      if (audio.isPlaying()) {
        audio.stop(false);
      }
      audio.play(1);
    } catch (e) {
      chiselLog("audio_play_failed", { name: name, error: "" + e });
    }
  }

  private clamp01(v: number): number {
    if (typeof v !== "number" || isNaN(v)) {
      return 0;
    }
    return Math.max(0, Math.min(1, v));
  }
}
