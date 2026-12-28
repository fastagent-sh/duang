import { EntityMark } from "@duang-ai/ui/blocks/entity-mark";
import { profileImageOf } from "../lib/profile-image";

/** A user's profile photo, or the existing initial when no supported photo loads. */
export function UserMark({
  name,
  image,
  size,
}: {
  name: string;
  image: string | null | undefined;
  size?: "sm" | "md" | "lg";
}) {
  return (
    <EntityMark name={name} image={profileImageOf(image)} size={size ?? "md"} />
  );
}
