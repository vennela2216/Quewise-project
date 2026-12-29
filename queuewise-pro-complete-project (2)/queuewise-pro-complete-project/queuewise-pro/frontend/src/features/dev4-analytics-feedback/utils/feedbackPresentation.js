export const FEEDBACK_TAGS = [
  "Fast Counter Service",
  "Helpful Staff",
  "Accurate Wait Time",
  "Smooth QR Check-In",
  "Clean Waiting Area",
];

const TAG_PREFIX = /^\[\[QW_TAGS:([^\]]*)\]\](?:\r?\n)?/;
const READABLE_TAG_PREFIX = /^\[([^\]]+)\](?:\s+|$)/;

export function encodeFeedbackComment(comment, tags = []) {
  const prefix = tags.length ? `[${tags.join(", ")}]` : "";
  const separator = prefix && comment?.trim() ? " " : "";
  const availableCommentLength = Math.max(0, 500 - prefix.length - separator.length);
  const trimmedComment = (comment || "").trim().slice(0, availableCommentLength);
  return `${prefix}${trimmedComment ? `${separator}${trimmedComment}` : ""}` || null;
}

export function parseFeedbackComment(value) {
  const comment = value || "";
  const legacyMatch = comment.match(TAG_PREFIX);
  if (legacyMatch) {
    return {
      tags: legacyMatch[1] ? legacyMatch[1].split(";").filter(Boolean) : [],
      comment: comment.slice(legacyMatch[0].length),
    };
  }
  const readableMatch = comment.match(READABLE_TAG_PREFIX);
  const readableTags = readableMatch?.[1].split(",").map((tag) => tag.trim()).filter(Boolean) || [];
  if (!readableMatch || readableTags.some((tag) => !FEEDBACK_TAGS.includes(tag))) {
    return { tags: [], comment };
  }
  return { tags: readableTags, comment: comment.slice(readableMatch[0].length) };
}
