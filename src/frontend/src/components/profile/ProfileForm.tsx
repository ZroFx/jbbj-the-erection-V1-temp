import type { Profile } from "@/backend";
import { friendlyError, useSaveCallerProfile } from "@/hooks/useQueries";
import { ExternalBlob } from "@caffeineai/object-storage";
import { useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { SiInstagram, SiTiktok, SiX, SiYoutube } from "react-icons/si";
import { AvatarPicker } from "./AvatarPicker";
import { profileGhostLink, profilePrimaryLink } from "./ProfileStates";
import { UsernameHint, useUsernameState } from "./UsernameField";

const MAX_BIO = 280;
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

const SOCIALS = [
  { key: "x", label: "X", Icon: SiX, placeholder: "@handle or x.com/…" },
  {
    key: "youtube",
    label: "YouTube",
    Icon: SiYoutube,
    placeholder: "@channel or youtube.com/…",
  },
  {
    key: "tiktok",
    label: "TikTok",
    Icon: SiTiktok,
    placeholder: "@handle or tiktok.com/…",
  },
  {
    key: "instagram",
    label: "Instagram",
    Icon: SiInstagram,
    placeholder: "@handle or instagram.com/…",
  },
] as const;

type SocialKey = (typeof SOCIALS)[number]["key"];

const labelClass = "label-cine text-[10px] text-muted-foreground";
const opt = (v: string) => (v.trim() ? v.trim() : undefined);

/** Profile setup / edit form. `initial` seeds the draft once on mount. */
export function ProfileForm({ initial }: { initial: Profile | null }) {
  const navigate = useNavigate();
  const save = useSaveCallerProfile();
  const [username, setUsername] = useState(initial?.username ?? "");
  const [bio, setBio] = useState(initial?.bio ?? "");
  const [socials, setSocials] = useState<Record<SocialKey, string>>({
    x: initial?.x ?? "",
    youtube: initial?.youtube ?? "",
    tiktok: initial?.tiktok ?? "",
    instagram: initial?.instagram ?? "",
  });
  const [existingAvatar, setExistingAvatar] = useState(initial?.avatar);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>();
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const usernameState = useUsernameState(username, initial?.username);
  const canSubmit =
    (usernameState === "available" || usernameState === "yours") &&
    bio.length <= MAX_BIO &&
    !save.isPending;

  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const pickFile = (f: File) => {
    if (!f.type.startsWith("image/")) {
      setAvatarError("Choose an image file.");
      return;
    }
    if (f.size > MAX_AVATAR_BYTES) {
      setAvatarError("That image is over 5 MB.");
      return;
    }
    setAvatarError(null);
    setFile(f);
    setPreviewUrl(URL.createObjectURL(f));
  };

  const clearAvatar = () => {
    setFile(null);
    setPreviewUrl(undefined);
    setExistingAvatar(undefined);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setError(null);
    try {
      let avatar = existingAvatar;
      if (file) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        setProgress(0);
        avatar = ExternalBlob.fromBytes(
          bytes,
          file.type,
          file.name,
        ).withUploadProgress((pct) => setProgress(pct));
      }
      const saved = await save.mutateAsync({
        username: username.trim(),
        bio: bio.trim(),
        avatar,
        x: opt(socials.x),
        youtube: opt(socials.youtube),
        tiktok: opt(socials.tiktok),
        instagram: opt(socials.instagram),
      });
      setProgress(null);
      void navigate({
        to: "/u/$username",
        params: { username: saved.username },
      });
    } catch (err) {
      setProgress(null);
      setError(friendlyError(err));
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      data-ocid="profile_edit.form"
      className="glass-panel animate-fade-up flex flex-col gap-10 rounded-sm p-6 md:p-10"
    >
      <fieldset className="flex flex-col gap-4">
        <legend className={labelClass}>Avatar</legend>
        <div className="mt-4">
          <AvatarPicker
            name={username}
            previewUrl={previewUrl}
            existing={existingAvatar}
            progress={progress}
            onPick={pickFile}
            onClear={clearAvatar}
            error={avatarError}
          />
        </div>
      </fieldset>

      <div className="flex flex-col gap-2">
        <label htmlFor="profile-username" className={labelClass}>
          Username <span className="text-accent">*</span>
        </label>
        <div className="relative">
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-display text-2xl italic text-muted-foreground">
            @
          </span>
          <input
            id="profile-username"
            value={username}
            onChange={(e) => setUsername(e.target.value.replace(/\s/g, ""))}
            maxLength={20}
            autoComplete="username"
            spellCheck={false}
            required
            aria-invalid={
              usernameState === "invalid" || usernameState === "taken"
            }
            aria-describedby="profile-username-hint"
            placeholder="your_name"
            data-ocid="profile_edit.username.input"
            className="glass-field h-14 w-full pl-10 pr-4 font-display text-2xl italic"
          />
        </div>
        <UsernameHint state={usernameState} id="profile-username-hint" />
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <label htmlFor="profile-bio" className={labelClass}>
            Bio
          </label>
          <span
            className={
              bio.length > MAX_BIO
                ? "font-mono text-[11px] text-destructive"
                : "font-mono text-[11px] text-muted-foreground"
            }
          >
            {bio.length}/{MAX_BIO}
          </span>
        </div>
        <textarea
          id="profile-bio"
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          rows={4}
          aria-invalid={bio.length > MAX_BIO}
          placeholder="Everybody has a price. What's yours?"
          data-ocid="profile_edit.bio.textarea"
          className="glass-field w-full resize-y px-4 py-3 text-base leading-relaxed"
        />
      </div>

      <fieldset className="flex flex-col gap-4">
        <legend className={labelClass}>Socials · optional</legend>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {SOCIALS.map(({ key, label, Icon, placeholder }) => (
            <div key={key} className="flex flex-col gap-2">
              <label
                htmlFor={`profile-${key}`}
                className="flex items-center gap-2 text-xs text-foreground/70"
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {label}
              </label>
              <input
                id={`profile-${key}`}
                value={socials[key]}
                onChange={(e) =>
                  setSocials((s) => ({ ...s, [key]: e.target.value }))
                }
                placeholder={placeholder}
                autoComplete="off"
                spellCheck={false}
                data-ocid={`profile_edit.${key}.input`}
                className="glass-field h-11 w-full px-4 text-sm"
              />
            </div>
          ))}
        </div>
      </fieldset>

      {error && (
        <p
          role="alert"
          data-ocid="profile_edit.error_state"
          className="text-sm text-destructive"
        >
          {error}
        </p>
      )}

      <div className="hairline-divider" />

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
        <button
          type="button"
          onClick={() =>
            initial
              ? void navigate({
                  to: "/u/$username",
                  params: { username: initial.username },
                })
              : void navigate({ to: "/" })
          }
          data-ocid="profile_edit.cancel_button"
          className={profileGhostLink}
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={!canSubmit}
          data-ocid="profile_edit.save_button"
          className={`${profilePrimaryLink} disabled:cursor-not-allowed disabled:opacity-50`}
        >
          {save.isPending && (
            <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
          )}
          {save.isPending
            ? progress !== null && file
              ? `Uploading ${Math.round(progress)}%`
              : "Saving…"
            : initial
              ? "Save profile"
              : "Claim profile"}
        </button>
      </div>
    </form>
  );
}
