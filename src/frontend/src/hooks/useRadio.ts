import { ExternalBlob, RadioError, type Track, createActor } from "@/backend";
import { type RadioTrack, useRadioStore } from "@/lib/radio/radioStore";
import { useActor } from "@caffeineai/core-infrastructure";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useCallerPrincipal } from "./useIsAdmin";

export const radioKeys = {
  all: ["radio"] as const,
  approved: ["radio", "approved"] as const,
  mine: (principal: string | null) => ["radio", "mine", principal] as const,
};

export const MAX_TRACK_BYTES = 15 * 1024 * 1024;
export const MAX_TEXT = 100;

const ALLOWED_MIME = [
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/aac",
  "audio/x-m4a",
  "audio/ogg",
  "audio/wav",
  "audio/x-wav",
  "audio/webm",
  "audio/flac",
];

const EXT_TO_MIME: Record<string, string> = {
  mp3: "audio/mpeg",
  m4a: "audio/x-m4a",
  aac: "audio/aac",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  wav: "audio/wav",
  webm: "audio/webm",
  flac: "audio/flac",
};

/** Returns the MIME type to send to the backend, or null if unsupported. */
export function resolveAudioMime(file: File): string | null {
  const type = file.type.toLowerCase();
  if (ALLOWED_MIME.includes(type)) return type;
  if (type === "" || type === "application/octet-stream") {
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    return EXT_TO_MIME[ext] ?? null;
  }
  return null;
}

export function validateAudioFile(file: File | null): string | null {
  if (!file) return "Choose an audio file to share.";
  if (!resolveAudioMime(file))
    return "That file type isn't supported. Use MP3, M4A, AAC, OGG, WAV, WebM or FLAC.";
  if (file.size > MAX_TRACK_BYTES) return "That file is over 15 MB.";
  if (file.size === 0) return "That file is empty.";
  return null;
}

export function validateText(value: string, label: string): string | null {
  const v = value.trim();
  if (v.length === 0) return `Enter a ${label}.`;
  if (v.length > MAX_TEXT)
    return `The ${label} must be ${MAX_TEXT} characters or fewer.`;
  return null;
}

export function radioErrorMessage(err: RadioError): string {
  switch (err) {
    case RadioError.anonymous:
      return "Sign in to share a song.";
    case RadioError.profileRequired:
      return "Set up your profile before sharing a song.";
    case RadioError.invalidTitle:
      return "The title must be between 1 and 100 characters.";
    case RadioError.invalidArtist:
      return "The artist must be between 1 and 100 characters.";
    case RadioError.permissionRequired:
      return "Confirm you have permission to share this audio.";
    case RadioError.unsupportedType:
      return "That audio format isn't supported.";
    case RadioError.tooLarge:
      return "That file is over 15 MB.";
    case RadioError.tooManyPending:
      return "You already have 5 songs awaiting approval. Try again once some are reviewed.";
    case RadioError.notFound:
      return "That track could not be found.";
    case RadioError.notAdmin:
      return "You're not allowed to do that.";
    default:
      return "Something went wrong. Please try again.";
  }
}

function toRadioTrack(t: Track): RadioTrack {
  return {
    id: t.id.toString(),
    title: t.title,
    artist: t.artist,
    url: t.audio.getDirectURL(),
  };
}

/** Public list of approved tracks. */
export function useApprovedTracks() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery<Track[]>({
    queryKey: radioKeys.approved,
    queryFn: async () => {
      if (!actor) return [];
      return actor.listApprovedTracks();
    },
    enabled: !!actor && !isFetching,
    staleTime: 60_000,
  });
}

/** Keeps the playback store in sync with the approved library. */
export function useRadioLibrarySync() {
  const { data } = useApprovedTracks();
  useEffect(() => {
    if (data) useRadioStore.getState().setTracks(data.map(toRadioTrack));
  }, [data]);
}

/** The caller's own submissions (any status). */
export function useMyTracks(enabled: boolean) {
  const { actor, isFetching } = useActor(createActor);
  const principal = useCallerPrincipal();
  return useQuery<Track[]>({
    queryKey: radioKeys.mine(principal),
    queryFn: async () => {
      if (!actor) return [];
      return actor.listMyTracks();
    },
    enabled: enabled && !!actor && !isFetching && !!principal,
  });
}

export interface SubmitTrackVars {
  title: string;
  artist: string;
  file: File;
  onProgress?: (pct: number) => void;
}

export function useSubmitTrack() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      title,
      artist,
      file,
      onProgress,
    }: SubmitTrackVars): Promise<Track> => {
      if (!actor) throw new Error("Still connecting. Try again in a moment.");
      const mimeType = resolveAudioMime(file);
      if (!mimeType)
        throw new Error(radioErrorMessage(RadioError.unsupportedType));
      const bytes = new Uint8Array(await file.arrayBuffer());
      let audio = ExternalBlob.fromBytes(bytes, mimeType, file.name);
      if (onProgress) audio = audio.withUploadProgress(onProgress);
      const res = await actor.submitTrack({
        title: title.trim(),
        artist: artist.trim(),
        audio,
        mimeType,
        sizeBytes: BigInt(file.size),
        permissionConfirmed: true,
      });
      if (res.__kind__ === "err") throw new Error(radioErrorMessage(res.err));
      return res.ok;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: radioKeys.all });
    },
  });
}
